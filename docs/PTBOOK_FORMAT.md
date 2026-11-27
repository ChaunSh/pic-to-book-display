# `.ptbook` project format (schema v1)

A `.ptbook` file is a ZIP archive. Both export modes share the extension and the manifest; only the
presence of `assets/` differs.

```text
book.ptbook
├── manifest.json            always
└── assets/                  embedded exports only
    ├── pages/asset_001.jpg
    ├── pages/asset_002.png
    └── stickers/asset_001.png
```

## Manifest

```jsonc
{
  "format": "ptbook",
  "schemaVersion": 1,
  "generator": "PicToBookDisplay 1.0.0",
  "exportedAt": 1730000000000,
  "embedded": true,
  "book": {
    "title": "Holiday",
    "paperSize": "A4",              // A3 | A4 | A5 | A6 | B4 | B5 | Letter | Legal | 16K | Large16K
    "orientation": "portrait",      // portrait | landscape
    "defaultFitMode": "contain",    // contain | cover | fill
    "createdAt": 1730000000000,
    "updatedAt": 1730000000000,
    "cover":    { "type": "solid", "backgroundColor": "#FFFFFF", "stickers": [] },
    "insideFrontCover":  { "type": "solid", "backgroundColor": "#FFFFFF", "stickers": [] },
    "insideBackCover":   { "type": "solid", "backgroundColor": "#FFFFFF", "stickers": [] },
    "backCover":{ "type": "solid", "backgroundColor": "#FFFFFF", "stickers": [] },
    "pages": [
      {
        "id": "page_ab12",
        "type": "image",
        "image": { "fileName": "IMG_0001.jpg", "internalPath": "assets/pages/asset_001.jpg", "id": "img_7f" },
        "backgroundColor": "#FFFFFF",
        "fitMode": "contain",
        "stickers": [
          {
            "id": "stk_19",
            "image": { "fileName": "star.png", "internalPath": "assets/stickers/asset_001.png", "id": "img_9a" },
            "x": 0.2, "y": 0.3, "width": 0.15, "height": 0.1, "zIndex": 0
          }
        ]
      }
    ]
  }
}
```

Notes:

- Page numbers are **not** stored; they are derived from array order (odd = right, even = left).
- Reading direction is fixed LTR and is not part of the schema.
- Sticker geometry is normalized to the page (`0..1`, origin top-left).
- `internalPath` exists only in embedded exports and is always `assets/pages|stickers/asset_NNN.ext`.

### Linked (manifest-only) exports

`"embedded": false` and no `assets/` directory. Each image is reduced to:

```json
{ "fileName": "IMG_0001.jpg" }
```

No absolute paths, hashes, sizes, asset ids or other resource identifiers are written. Local
`localPath` values stay in the app's own project file and never enter the archive.

## Validation rules (enforced by `ptbook-core`)

Before a single byte is extracted:

1. The archive must contain a readable `manifest.json` (≤ 64 MB).
2. Every entry name must be relative, ASCII (`A–Z a–z 0–9 . _ - space`), with no `..`, `.`, empty
   segments, drive letters, backslashes or NUL bytes.
3. Only `manifest.json` and `assets/**.{png,jpg,jpeg,webp,bmp}` are accepted. Executables, SVG, HTML
   and any other content are rejected.
4. Duplicate entry names (case-insensitive) are rejected.
5. Entry names must resolve inside the destination folder (`enclosed_name` + lexical containment).
6. Extraction destinations are restricted to `<app data>/library/books/<bookId>`.
7. `schemaVersion` must be `1`; a newer version is refused with an "update the app" message.
8. Embedded manifests must provide `internalPath` for every image.
9. Assets are stored **uncompressed** in the ZIP so original bytes round-trip exactly.
10. `insideFrontCover` (封2) and `insideBackCover` (封3) are optional so manifests written by 1.0.x
    still import; they default to blank white surfaces. Everything else in the manifest is required.

Import flow: `inspect` (validate + read manifest) → `extract` (only into app storage) → hydrate the
book model → for linked projects, relink by file name before saving.

## Relinking rules

- Search every selected folder recursively for supported images.
- Match case-insensitively on the **file name** only.
- One match → linked automatically.
- Zero matches → missing; the user may browse for a replacement.
- More than one match → ambiguous; the user must choose. The app never picks for you.
