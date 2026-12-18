#!/usr/bin/env python3
"""Generate the original Sigma body and its normalized alpha crop (Pillow)."""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw

cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument("padded", type=Path)
cli.add_argument("cropped", type=Path)
args = cli.parse_args()

# Draw at 3× for crisp anti-aliasing and resize only the source pixels.
S, W, H = 3, 456, 286
im = Image.new("RGBA", (W*S, H*S))
X, Y, BW, BH = 68, 52, 320, 182

def pos(points):
    return [((X+x)*S, (Y+y)*S) for x,y in points]

def shell(x,y,w,h,r):
    return [(x+r,y),(x+w-r,y),(x+w,y+r),(x+w,y+h-r),(x+w-r,y+h),
            (x+r,y+h),(x,y+h-r),(x,y+r)]

def polygon(points, color, dest=im):
    ImageDraw.Draw(dest).polygon(pos(points), fill=color)

polygon(shell(0,0,BW,BH,8), "#a26838")
polygon(shell(2,2,BW-4,BH-4,7), "#472618")

metal = Image.new("RGBA", im.size)
d = ImageDraw.Draw(metal)
for y in range(BH*S+1):
    for x in range(BW*S+1):
        # Low-key, diffuse highlight on a warm resin package.
        rel_x, rel_y = x/(BW*S), y/(BH*S)
        light = (1-rel_y)*12 + (1-abs(rel_x-0.42)*1.4)*9
        noise = ((x*61 + y*17) % 7 - 3) / 4
        d.point((X*S+x,Y*S+y), (round(50+light+noise),round(29+light*0.72+noise),round(21+light*0.51)))
shape = Image.new("L", im.size)
polygon(shell(4,4,BW-8,BH-8,5), 255, shape)
im.paste(metal, mask=shape)

# Restrained bevel details; no decorative leads or port labels in the PNG.
polygon([(10,4),(310,4),(314,8),(6,8)], "#b87b48")
polygon([(7,174),(313,174),(309,178),(11,178)], "#321e17")
for i in (0, 1):
    y = 28 + i*119
    polygon([(20,y),(55,y),(55,y+1),(20,y+1)], "#795237")
    polygon([(265,y),(300,y),(300,y+1),(265,y+1)], "#795237")

# Original drawn Sigma mark, not a font or external graphic.
mark = [(120,48),(197,48),(197,59),(143,59),(171,89),(171,94),
        (142,122),(197,122),(197,134),(120,134),(120,124),
        (154,91),(120,57)]
polygon([(x+2,y+3) for x,y in mark], "#2e1b15")
polygon(mark, "#efbd89")
polygon([(124,49),(196,49),(196,52),(126,52)], "#f7cc9c")

im = im.resize((W,H), Image.Resampling.LANCZOS)
im.save(args.padded, optimize=True)
bounds = im.getchannel("A").getbbox()
assert bounds is not None and bounds != (0, 0, W, H)
im.crop(bounds).save(args.cropped, optimize=True)
