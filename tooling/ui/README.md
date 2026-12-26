<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.seedcord.org/assets/wordmark-dark.webp" />
    <img src="https://cdn.seedcord.org/assets/wordmark-light.webp" alt="seedcord" width="440" />
  </picture>
</div>

# @seedcord/ui

A private package for the code and styles that seedcord's sites share. The components and hooks come from `@seedcord/ui`. The rest is split into smaller entries so a config file or a Worker doesn't load every component:

- `@seedcord/ui/agents` has the links and rules for coding agents, and the seedcord skill
- `@seedcord/ui/brand` has the logo and the favicon
- `@seedcord/ui/cards` has the Discord link cards and the social images
- `@seedcord/ui/code` has the syntax highlighting
- `@seedcord/ui/markdown` has the helpers for each page's Markdown copy, and the reading time
- `@seedcord/ui/site` has the site URLs, the JSON-LD, and the paths of each page's extra files
- `@seedcord/ui/site/fetchAsset` serves a site's files from its Worker. It has its own entry because it imports `@seedcord/utils`, which a `next.config.ts` can't load.
- `@seedcord/ui/site/staticExport` has the shared Next.js config. It has its own entry because it imports `next/constants`, which plain Node can't load.

Run `vp run dev` in this folder to rebuild on save while a site's dev server is running.

---

<p align="center"><sub>Built by <a href="https://github.com/materwelonDhruv">@materwelonDhruv</a></sub></p>
