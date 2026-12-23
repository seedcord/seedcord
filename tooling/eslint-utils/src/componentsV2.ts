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
const ROW_REPLACER = 'setComponents';
const ROW_FILLERS = new Set(['addComponents', ROW_REPLACER]);

// a union like `ButtonBuilder | OverflowMenuBuilder` can still be a button at run time
function isOnlyMenus(type: ts.Type, checker: ts.TypeChecker): boolean {
    const members = type.isUnion() ? type.types : [type];
    return members.every((member) => extendsDjsType(checker, member, OVERFLOW_MENU));
}

function rowTypeHoldsOnlyMenus(type: ts.Type, checker: ts.TypeChecker): boolean {
    if (!extendsDjsType(checker, type, ACTION_ROW)) return false;
    const components = type.getProperty('components');
    if (components === undefined) return false;
    const held = checker.getTypeOfSymbol(components).getNumberIndexType();
    return held !== undefined && isOnlyMenus(held, checker);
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
    // the loop reaches a setComponents before the calls that it replaced because collectChain lists the last call first
    for (const call of collectChain(element)) {
        const name = methodName(call);
        if (name === undefined || !ROW_FILLERS.has(name)) continue;
        const addsMenu = call.arguments.some((arg) => {
            const argType = services.getTypeAtLocation(arg.type === AST_NODE_TYPES.SpreadElement ? arg.argument : arg);
            // addComponents also takes an array
            return isOnlyMenus(argType.getNumberIndexType() ?? argType, checker);
        });
        if (addsMenu) return true;
        if (name === ROW_REPLACER) return false;
    }
    return false;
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
