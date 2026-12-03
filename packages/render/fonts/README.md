# Syne

ChessArt's brand typeface, by Bonjour Monde, Lucas Descroix and George Triantafyllakos. Licensed under the SIL Open Font License 1.1 (`OFL.txt`), which allows bundling and redistribution.

| File | What it is |
| --- | --- |
| `Syne[wght].ttf` | The variable font (weights 400–800), unchanged from the Google Fonts repository: [`ofl/syne`](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/syne) at commit `8b0a1d0`. |
| `OFL.txt` | Its licence, from the same place. |
| `Syne-Regular.ttf` … `Syne-ExtraBold.ttf` | Static instances at 400, 500, 600, 700 and 800, cut from the variable font. |

resvg (the print renderer) ignores a variable font's weight axis and would draw every weight as Regular, so print files use the static instances. They were made with fontTools 4.55.3:

```python
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

for name, wght in [("Regular", 400), ("Medium", 500), ("SemiBold", 600), ("Bold", 700), ("ExtraBold", 800)]:
    instancer.instantiateVariableFont(TTFont("Syne[wght].ttf"), {"wght": wght}, updateFontNames=True).save(f"Syne-{name}.ttf")
```

The licence has no Reserved Font Name, so the instances keep the name Syne. After changing these files, regenerate the advance widths that layouts measure text with: `npm run metrics -w @chessart/render`.
