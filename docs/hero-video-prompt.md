# Hero story: Google Flow prompt

The hero shows four stills with crossfades and captions (`src/components/marketing/hero-story.tsx`). Stills are much
lighter than video. Generate one 2 x 2 storyboard, so the characters stay the same, then run:

```bash
node scripts/hero-frames.mjs path/to/storyboard.png
```

## Prompt

```
Create ONE image: a 2x2 storyboard of four equal 16:9 panels, edge to edge, with no gaps, no borders and no frames between them. Overall image 16:9, highest resolution.

STYLE (all panels): modern 3D animated feature film, premium quality, soft rounded shapes, expressive faces, rich textures, cinematic soft lighting, shallow depth of field. A warm evening street in an Indian city. Colour palette: deep forest green #163528, fresh lime #D6F26A, warm cream #F3F6F1, amber lamp light.

CHARACTERS (identical in every panel):
PRIYA: Indian woman, 27, shoulder-length black hair, mustard kurta, denim jacket, canvas tote bag, holding a phone.
RAVI: Indian man, 48, salt-and-pepper moustache, forest green apron over a cream shirt, warm eyes, a proud home-style cook.
PLACES: two small eateries side by side. Ravi's has delicious steaming food but a dim bulb and a faded blank sign. The new one next door has a bright lime awning, fairy lights and ordinary food.

TOP LEFT: Priya stops on the street, one hand on her stomach, smiling and searching on her glowing phone. Medium close-up.
TOP RIGHT: A glowing card with five gold stars and a picture of the lime-awning eatery floats from her phone. She follows it, walking straight past Ravi's doorway without looking. Ravi watches, holding a steaming plate.
BOTTOM LEFT: Ravi alone at his empty counter, looking sadly through the window at the long queue next door, his phone in his hand. Close, emotional.
BOTTOM RIGHT: Ravi's shop now glows warm and lime, full of happy customers. Priya sits smiling with a plate of food while Ravi beams beside her. Wide, joyful.

COMPOSITION: keep faces and action in the upper two thirds of every panel; keep the bottom third calm and darker, for captions added later.
Absolutely no text, letters, numbers, logos or watermarks anywhere.
```
