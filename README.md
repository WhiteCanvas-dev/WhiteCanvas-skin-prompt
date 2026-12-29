**English** | [日本語](README.ja.md)

# Prompt View

A skin for reading the prompts of AI-generated images. It lays the images out in a grid and shows the prompt and generation settings of the selected image in a side column, so you can check one image after another without opening them.

![A grid of images on the left; the prompt and generation settings of the selected image on the right](docs/screenshot.webp)

## What it does

- Lays images out in columns, keeping each image's aspect ratio (videos and archives are not shown). The sliders in the top bar change the thumbnail size (the number of columns) and the spacing (the same in every tab, and kept after a restart)
- When you select an image, the side column shows its prompt, negative prompt and generation settings (model, sampler, steps, CFG, seed, LoRA and so on)
- The generation settings sit on a card above the prompt: the model name as its heading, steps, CFG, seed and clip skip as large numbers, and LoRA weights as bars
- Like the side panel of the default view, the prompt is shown as one badge per comma-separated chunk. Weighted terms such as `(term:1.2)`, extra networks such as `<lora:name:weight>` and names with `\(` `\)` use the same colors as the default view. Click a chunk to copy just that chunk
- Switch between "Structured Data" (chunks) and "Source Text" (the original text), as in the side panel of the default view. Your choice is remembered
- Copy the prompt, the negative prompt or the seed with their own buttons. "Copy all" copies everything in a form that a generation tool (A1111 and others) can load, settings included, when pasted into its prompt box
- Click the model name to show only the images made with that model
- Double-click an image to show the original file large inside the same tab (the side column stays). The mouse wheel, or the round arrows on either side of the image, go to the previous / next image
- The search box, sorting, filters and the left panel are the same as in the default view

There is no prompt editing. The skin is for reading only.

## Requirements

The side column shows what the AI Meta extensions ("AI Meta — Stable Diffusion / A1111" and "AI Meta — ComfyUI", both bundled) read from the image. For an image they could not read, or one that is not AI-generated, it says "This image has no generation info."

## Controls

| Action | Result |
|---|---|
| Click an image | Select it (the side column switches to that image) |
| Double-click an image | Show it large inside the same tab |
| <kbd>←</kbd> <kbd>→</kbd> | Select the previous / next image |
| <kbd>↑</kbd> <kbd>↓</kbd> | Select the image above / below (the previous / next image while one is shown large) |
| Mouse wheel (while shown large) | Down for the next image, up for the previous one |
| <kbd>Home</kbd> <kbd>End</kbd> | Go to the first / last image |
| <kbd>Enter</kbd> | Show the selected image large (while one is shown large: open it in the viewer) |
| <kbd>Esc</kbd> | Go back to the grid from the detail view / clear the selection in the grid |
| Right-click an image | The same context menu as in the default view |

While an image is shown large, <kbd>Alt</kbd>+<kbd>←</kbd> (back) also returns to the grid. "Open in the viewer" opens it in the regular viewer.

![An image shown large inside the same tab after a double-click](docs/detail.webp)

## Settings

Change these under Settings → Skin → Prompt View.

| Setting | Description | Default |
|---|---|---|
| Color theme | Lagoon / Plum / Paper | Lagoon |
| Grid columns | 2–12. The slider in the top bar changes it too; whichever you change last applies | 5 |
| Side column width | 280–720 px. On a narrow window it is limited to about half the window | 420 |
| Prompt text size | 12–22 px | 14 |
| Show the negative prompt | | On |
| Show generation settings | Model, sampler, steps, CFG, seed, LoRA and so on | On |

## Requirements for the app

WhiteCanvas 0.1.7 or later.

## License

MIT
