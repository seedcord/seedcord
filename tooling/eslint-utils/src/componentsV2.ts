import { AST_NODE_TYPES } from '@typescript-eslint/utils';

import { extendsDjsType } from './typeUtils';
import { collectChain, methodName, propertyKeyIs } from './utils';

import type { ParserServicesWithTypeInformation, TSESTree } from '@typescript-eslint/utils';
import type * as ts from 'typescript';

// the components v2 layout builders that require the IsComponentsV2 message flag
const V2_BUILDERS = new Set([
    'ContainerBuilder',
    'SectionBuilder',
    'TextDisplayBuilder',
    'MediaGalleryBuilder',
    'FileBuilder',
    'SeparatorBuilder',
    'ThumbnailBuilder',
    'CollapsibleBuilder'
]);

const ACTION_ROW = 'ActionRowBuilder';
const OVERFLOW_MENU = 'OverflowMenuBuilder';
const ROW_FILLERS = new Set(['addComponents', 'setComponents']);

// only a row of menus counts because a union like MessageActionRowComponentBuilder allows a menu without holding one
function rowTypeHoldsOnlyMenus(type: ts.Type, checker: ts.TypeChecker): boolean {
    if (!extendsDjsType(checker, type, ACTION_ROW)) return false;
    const components = type.getProperty('components');
    if (components === undefined) return false;
    const held = checker.getTypeOfSymbol(components).getNumberIndexType();
    if (held === undefined) return false;
    const members = held.isUnion() ? held.types : [held];
    return members.every((member) => extendsDjsType(checker, member, OVERFLOW_MENU));
}

// the base-chain walk also catches user subclasses of a v2 builder
function isV2Type(type: ts.Type, checker: ts.TypeChecker): boolean {
    return extendsDjsType(checker, type, V2_BUILDERS) || rowTypeHoldsOnlyMenus(type, checker);
}

// only ActionRowBuilder's addComponents and setComponents accept an overflow menu
function rowCallAddsMenu(
    element: TSESTree.Node,
    services: ParserServicesWithTypeInformation,
    checker: ts.TypeChecker
): boolean {
    if (element.type !== AST_NODE_TYPES.CallExpression) return false;
    return collectChain(element).some((call) => {
        const name = methodName(call);
        return (
            name !== undefined &&
            ROW_FILLERS.has(name) &&
            call.arguments.some((arg) => {
                const argType = services.getTypeAtLocation(
                    arg.type === AST_NODE_TYPES.SpreadElement ? arg.argument : arg
                );
                // addComponents also takes an array
                return extendsDjsType(checker, argType.getNumberIndexType() ?? argType, OVERFLOW_MENU);
            })
        );
    });
}

function arrayHoldsV2(type: ts.Type | undefined, checker: ts.TypeChecker): boolean {
    const elementType = type?.getNumberIndexType();
    return elementType !== undefined && isV2Type(elementType, checker);
}

function componentsValueIsV2(
    value: TSESTree.Node,
    services: ParserServicesWithTypeInformation,
    checker: ts.TypeChecker
): boolean {
    if (value.type === AST_NODE_TYPES.ArrayExpression) {
        return value.elements.some((element) => {
            if (element === null) return false;
            if (element.type === AST_NODE_TYPES.SpreadElement) {
                return arrayHoldsV2(services.getTypeAtLocation(element.argument), checker);
            }
            return (
                isV2Type(services.getTypeAtLocation(element), checker) || rowCallAddsMenu(element, services, checker)
            );
        });
    }
    return arrayHoldsV2(services.getTypeAtLocation(value), checker);
}

// the last components contributor (a key or a spread) sets the value because object properties apply left to right
export function hasV2Components(
    node: TSESTree.ObjectExpression,
    services: ParserServicesWithTypeInformation,
    checker: ts.TypeChecker
): boolean {
    let holdsV2 = false;
    for (const prop of node.properties) {
        if (prop.type === AST_NODE_TYPES.Property && propertyKeyIs(prop, 'components')) {
            holdsV2 = componentsValueIsV2(prop.value, services, checker);
        } else if (prop.type === AST_NODE_TYPES.SpreadElement) {
            const symbol = services.getTypeAtLocation(prop.argument).getProperty('components');
            if (symbol !== undefined) holdsV2 = arrayHoldsV2(checker.getTypeOfSymbol(symbol), checker);
        }
    }
    return holdsV2;
}
