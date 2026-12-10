"""Generates the demo venues' dish illustrations (public/demo): gold line art on a warm
ground with a faint zellige star pattern. Run once; output is committed."""
import pathlib, sys

# Usage: python3 scripts/make-demo-illustrations.py public/demo
OUT = pathlib.Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
CREAM = "#F4EBDD"
GOLD = "#E6C77A"
GOLD_DEEP = "#C9A24B"

GROUNDS = {
    "coffee": ("#6A4430", "#2B1A12"),
    "tea": ("#46563D", "#1B2418"),
    "citrus": ("#7C5A1F", "#2F210C"),
    "pastry": ("#7A2637", "#2C0B13"),
    "main": ("#6A4526", "#24160C"),
    "starter": ("#5E3A24", "#22130B"),
    "sea": ("#2F4E58", "#101E24"),
    "dessert": ("#6E4B2E", "#2A1A10"),
}

def frame(ground, motif):
    light, dark = GROUNDS[ground]
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
<defs>
<radialGradient id="bg" cx="50%" cy="40%" r="78%"><stop offset="0" stop-color="{light}"/><stop offset="1" stop-color="{dark}"/></radialGradient>
<pattern id="z" width="100" height="100" patternUnits="userSpaceOnUse">
<g fill="none" stroke="{GOLD}" stroke-width="1.2" opacity=".16">
<rect x="29" y="29" width="42" height="42"/><rect x="29" y="29" width="42" height="42" transform="rotate(45 50 50)"/>
<circle cx="50" cy="50" r="6"/><path d="M0 50h8M92 50h8M50 0v8M50 92v8"/>
</g></pattern>
<radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="{GOLD}" stop-opacity=".22"/><stop offset="1" stop-color="{GOLD}" stop-opacity="0"/></radialGradient>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16"/></filter>
</defs>
<rect width="600" height="600" fill="url(#bg)"/>
<rect width="600" height="600" fill="url(#z)"/>
<circle cx="300" cy="300" r="250" fill="url(#glow)"/>
<ellipse cx="300" cy="470" rx="200" ry="26" fill="#000" opacity=".35" filter="url(#soft)"/>
<g fill="none" stroke="{CREAM}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" transform="translate(300 330) scale(1.2) translate(-300 -330)">
{motif}
</g>
</svg>
"""

STEAM = f'<path d="M262 150c-14-20 14-30 0-52M300 140c-14-20 14-30 0-52M338 150c-14-20 14-30 0-52" stroke="{GOLD}" stroke-width="4"/>'

MOTIFS = {
    # Small espresso cup on its saucer.
    "espresso": f"""
<path d="M180 430h240" stroke="{GOLD}"/>
<path d="M150 418c40 28 260 28 300 0" />
<path d="M220 300h160l-12 92c-4 22-24 34-46 34h-44c-22 0-42-12-46-34z" fill="#2B1A12" fill-opacity=".35"/>
<path d="M380 318c40-6 52 50 0 54"/>
<path d="M232 316c30 10 106 10 136 0" stroke="{GOLD}" stroke-width="3"/>
{STEAM}""",
    # Large cup with a foam heart.
    "cappuccino": f"""
<path d="M140 440c50 30 270 30 320 0" />
<path d="M180 450h240" stroke="{GOLD}"/>
<path d="M186 270h228l-16 120c-6 34-34 54-68 54h-60c-34 0-62-20-68-54z" fill="#2B1A12" fill-opacity=".35"/>
<path d="M414 292c58-8 70 70 0 76"/>
<ellipse cx="300" cy="270" rx="114" ry="24" fill="{GOLD_DEEP}" fill-opacity=".35"/>
<path d="M300 288c-22-14-30-2-22 8l22 16 22-16c8-10 0-22-22-8z" fill="{CREAM}" stroke="none"/>
{STEAM}""",
    # A Tunisian tea glass with mint and pine nuts.
    "tea": f"""
<path d="M236 210h128l-18 226c-2 14-12 22-26 22h-40c-14 0-24-8-26-22z" fill="#1B2418" fill-opacity=".35"/>
<path d="M244 300h112" stroke="{GOLD}" stroke-width="3"/>
<path d="M270 190c-30-46 10-78 48-62-18 10-26 34-48 62z" fill="#7FA36A" fill-opacity=".55" stroke="{GOLD}" stroke-width="3"/>
<path d="M318 196c10-44 56-56 80-24-22 2-44 14-80 24z" fill="#7FA36A" fill-opacity=".55" stroke="{GOLD}" stroke-width="3"/>
<ellipse cx="276" cy="276" rx="9" ry="5" fill="{GOLD}" stroke="none"/><ellipse cx="300" cy="270" rx="9" ry="5" fill="{GOLD}" stroke="none"/><ellipse cx="324" cy="278" rx="9" ry="5" fill="{GOLD}" stroke="none"/>
<path d="M200 470h200" stroke="{GOLD}"/>""",
    # Tall glass, lemon wheel and straw.
    "lemonade": f"""
<path d="M230 170h140l-22 280c-2 12-10 20-24 20h-48c-14 0-22-8-24-20z" fill="#F5E6A8" fill-opacity=".18"/>
<path d="M240 250h120" stroke="{GOLD}" stroke-width="3"/>
<path d="M330 120l-30 200" stroke="{GOLD}" stroke-width="6"/>
<circle cx="372" cy="176" r="46" fill="#E9C94A" fill-opacity=".35" stroke="{GOLD}"/>
<path d="M372 130v92M326 176h92M340 144l64 64M404 144l-64 64" stroke="{GOLD}" stroke-width="2.5"/>
<path d="M262 300c6 10 18 10 24 0M296 350c6 10 18 10 24 0M260 400c6 10 18 10 24 0" stroke-width="3" opacity=".6"/>""",
    # Orange juice with half an orange.
    "orange": f"""
<path d="M214 190h132l-18 260c-2 12-10 20-24 20h-48c-14 0-22-8-24-20z" fill="#F0A030" fill-opacity=".35"/>
<path d="M222 250h116" stroke="{GOLD}" stroke-width="3"/>
<path d="M352 440a74 74 0 0 1 148 0z" fill="#F0A030" fill-opacity=".4" stroke="{GOLD}"/>
<path d="M426 440v-66M426 440l-50-40M426 440l50-40" stroke="{GOLD}" stroke-width="2.5"/>
<path d="M150 470h360" stroke="{GOLD}"/>""",
    # Bambalouni: a sugared ring doughnut on paper.
    "bambalouni": f"""
<path d="M150 420l300 0-40 40H190z" stroke="{GOLD}" fill="{CREAM}" fill-opacity=".08"/>
<ellipse cx="300" cy="330" rx="150" ry="92" fill="#C98A3D" fill-opacity=".45"/>
<ellipse cx="300" cy="320" rx="52" ry="28" fill="#2C0B13" fill-opacity=".7"/>
<path d="M190 300c30-40 190-40 220 0" stroke="{GOLD}" stroke-width="3"/>
<g fill="{CREAM}" stroke="none"><circle cx="220" cy="300" r="4"/><circle cx="250" cy="280" r="3"/><circle cx="350" cy="276" r="4"/><circle cx="384" cy="298" r="3"/><circle cx="300" cy="268" r="3"/><circle cx="210" cy="350" r="3"/><circle cx="392" cy="352" r="4"/></g>""",
    # A plate of diamond pastries.
    "pastries": f"""
<ellipse cx="300" cy="380" rx="200" ry="70" fill="{CREAM}" fill-opacity=".08"/>
<ellipse cx="300" cy="380" rx="160" ry="52" stroke="{GOLD}" stroke-width="3"/>
<path d="M230 330l40-40 40 40-40 40z" fill="#C98A3D" fill-opacity=".5"/>
<path d="M300 350l40-40 40 40-40 40z" fill="#C98A3D" fill-opacity=".5"/>
<path d="M266 380l40-40 40 40-40 40z" fill="#C98A3D" fill-opacity=".6"/>
<path d="M248 330h44M318 350h44M284 380h44" stroke="{GOLD}" stroke-width="2.5"/>
<g fill="#7FA36A" stroke="none"><circle cx="270" cy="322" r="5"/><circle cx="340" cy="342" r="5"/><circle cx="306" cy="372" r="5"/></g>""",
    # A deep bowl with a spoon (chorba, bsissa, assida, bouza).
    "bowl": f"""
<path d="M160 320h280c0 84-62 136-140 136s-140-52-140-136z" fill="#2B1A12" fill-opacity=".35"/>
<ellipse cx="300" cy="320" rx="140" ry="30" fill="#B5652E" fill-opacity=".45"/>
<path d="M220 470h160" stroke="{GOLD}"/>
<path d="M392 300l70-110" stroke="{GOLD}" stroke-width="7"/>
<g fill="{GOLD}" stroke="none"><circle cx="262" cy="318" r="5"/><circle cx="300" cy="312" r="5"/><circle cx="336" cy="324" r="5"/></g>
{STEAM}""",
    # Couscous: a dome of grain crowned with vegetables and meat.
    "couscous": f"""
<ellipse cx="300" cy="420" rx="220" ry="56" fill="{CREAM}" fill-opacity=".08"/>
<path d="M140 410c0-110 70-170 160-170s160 60 160 170z" fill="#D8B26A" fill-opacity=".45"/>
<path d="M210 300c20 10 40 10 60 0M330 300c20 10 40 10 60 0M240 350c20 10 40 10 60 0M300 360c20 10 40 10 60 0" stroke="{GOLD}" stroke-width="2.5"/>
<path d="M250 250l-26-60M300 240v-66M350 250l26-60" stroke="#E9803A" stroke-width="12"/>
<ellipse cx="300" cy="236" rx="48" ry="26" fill="#7A2E1F" fill-opacity=".6"/>
<circle cx="236" cy="262" r="12" fill="#7FA36A" fill-opacity=".7"/><circle cx="364" cy="262" r="12" fill="#7FA36A" fill-opacity=".7"/>""",
    # Brik: a golden triangle with an egg yolk peeking out.
    "brik": f"""
<ellipse cx="300" cy="420" rx="210" ry="54" fill="{CREAM}" fill-opacity=".08"/>
<path d="M150 400l150-200 150 200z" fill="#D89A3E" fill-opacity=".5"/>
<path d="M190 380l110-150 110 150" stroke="{GOLD}" stroke-width="2.5"/>
<circle cx="300" cy="344" r="26" fill="#F2B632" stroke="{GOLD}"/>
<path d="M410 420c30-20 50-10 60 10" stroke="#E9C94A" stroke-width="4"/>
<circle cx="452" cy="400" r="18" fill="#E9C94A" fill-opacity=".5"/>""",
    # Ojja: a pan of tomato, peppers and eggs.
    "ojja": f"""
<circle cx="290" cy="340" r="150" fill="#2B1A12" fill-opacity=".4"/>
<circle cx="290" cy="340" r="124" fill="#B8392A" fill-opacity=".55"/>
<path d="M440 340h110" stroke-width="12"/>
<circle cx="250" cy="310" r="30" fill="{CREAM}" fill-opacity=".9" stroke="none"/><circle cx="250" cy="310" r="13" fill="#F2B632" stroke="none"/>
<circle cx="330" cy="370" r="30" fill="{CREAM}" fill-opacity=".9" stroke="none"/><circle cx="330" cy="370" r="13" fill="#F2B632" stroke="none"/>
<path d="M300 280c20-6 40 4 44 20M220 380c10 14 30 18 46 10" stroke="#7FA36A" stroke-width="7"/>""",
    # Skewers and merguez over embers.
    "grill": f"""
<path d="M140 420h320" stroke="{GOLD}"/>
<path d="M150 260l300 60M150 330l300 60" stroke="{GOLD}" stroke-width="4"/>
<g fill="#8A3B22" fill-opacity=".7" stroke="{CREAM}" stroke-width="4">
<rect x="190" y="248" width="44" height="34" rx="8" transform="rotate(11 212 265)"/><rect x="262" y="262" width="44" height="34" rx="8" transform="rotate(11 284 279)"/><rect x="334" y="276" width="44" height="34" rx="8" transform="rotate(11 356 293)"/>
</g>
<path d="M200 330c40 12 80 18 120 24M330 356c30 6 60 12 90 18" stroke="#B8392A" stroke-width="18"/>
<path d="M200 470c20-24 40 0 60-24s40 0 60-24 40 0 60-24" stroke="#E9803A" stroke-width="4"/>""",
    # A whole grilled fish with lemon.
    "fish": f"""
<ellipse cx="300" cy="400" rx="230" ry="60" fill="{CREAM}" fill-opacity=".08"/>
<path d="M140 340c60-70 200-80 290 0-90 80-230 70-290 0z" fill="#9FB4B8" fill-opacity=".35"/>
<path d="M430 340l60-44v88z" fill="#9FB4B8" fill-opacity=".35"/>
<circle cx="190" cy="330" r="8" fill="{CREAM}" stroke="none"/>
<path d="M250 300l20 40-20 40M300 292l20 48-20 48M350 300l20 40-20 40" stroke="{GOLD}" stroke-width="3"/>
<path d="M150 440a40 40 0 0 1 80 0z" fill="#E9C94A" fill-opacity=".5" stroke="{GOLD}"/>""",
    # Méchouia: grilled peppers, egg, tuna and olives on a plate.
    "salad": f"""
<ellipse cx="300" cy="360" rx="200" ry="96" fill="{CREAM}" fill-opacity=".1"/>
<ellipse cx="300" cy="360" rx="164" ry="74" stroke="{GOLD}" stroke-width="3"/>
<path d="M200 360c40-40 160-40 200 0-40 30-160 30-200 0z" fill="#7A2E1F" fill-opacity=".55"/>
<ellipse cx="300" cy="340" rx="26" ry="18" fill="{CREAM}" stroke="none"/><circle cx="300" cy="340" r="9" fill="#F2B632" stroke="none"/>
<g fill="#2B1A12" stroke="{GOLD}" stroke-width="2"><ellipse cx="240" cy="356" rx="9" ry="7"/><ellipse cx="364" cy="352" rx="9" ry="7"/><ellipse cx="330" cy="380" rx="9" ry="7"/></g>
<path d="M252 384c16 6 34 6 50 0" stroke="#D8B26A" stroke-width="8"/>""",
    # A bowl of seasonal fruit.
    "fruit": f"""
<path d="M160 340h280c0 70-62 116-140 116s-140-46-140-116z" fill="#2B1A12" fill-opacity=".35"/>
<circle cx="250" cy="310" r="44" fill="#F0A030" fill-opacity=".5"/>
<circle cx="340" cy="300" r="40" fill="#B8392A" fill-opacity=".5"/>
<circle cx="300" cy="270" r="34" fill="#7FA36A" fill-opacity=".5"/>
<path d="M340 260c10-20 26-26 40-22" stroke="#7FA36A" stroke-width="5"/>
<path d="M220 470h160" stroke="{GOLD}"/>""",
}

DISHES = {
    "cafe-direct": ("coffee", "espresso"),
    "cafe-turc": ("coffee", "espresso"),
    "capucin": ("coffee", "cappuccino"),
    "cafe-creme": ("coffee", "cappuccino"),
    "the-menthe": ("tea", "tea"),
    "the-pignons": ("tea", "tea"),
    "citronnade": ("citrus", "lemonade"),
    "limonade-menthe": ("tea", "lemonade"),
    "jus-orange": ("citrus", "orange"),
    "bambalouni": ("pastry", "bambalouni"),
    "makroudh": ("pastry", "pastries"),
    "baklawa": ("pastry", "pastries"),
    "bsissa": ("dessert", "bowl"),
    "brik": ("starter", "brik"),
    "mechouia": ("starter", "salad"),
    "chorba": ("starter", "bowl"),
    "ojja": ("starter", "ojja"),
    "couscous-agneau": ("main", "couscous"),
    "couscous-poisson": ("sea", "couscous"),
    "grillade": ("main", "grill"),
    "loup": ("sea", "fish"),
    "assida": ("dessert", "bowl"),
    "bouza": ("dessert", "bowl"),
    "fruits": ("dessert", "fruit"),
}

for name, (ground, motif) in DISHES.items():
    (OUT / f"{name}.svg").write_text(frame(ground, MOTIFS[motif]))

# Logos: a jasmine flower and a Tunisian door arch, gold on dark.
LOGO = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
<defs><radialGradient id="b" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="{light}"/><stop offset="1" stop-color="{dark}"/></radialGradient></defs>
<rect width="200" height="200" fill="url(#b)"/>
<g fill="none" stroke="#E6C77A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">{art}</g>
</svg>
"""
jasmine = "".join(
    f'<path d="M100 100c-10-22-10-44 0-58 10 14 10 36 0 58z" transform="rotate({angle} 100 100)" fill="#F4EBDD" fill-opacity=".12"/>'
    for angle in (0, 72, 144, 216, 288)
) + '<circle cx="100" cy="100" r="9" fill="#E6C77A" stroke="none"/>'
arch = ('<path d="M60 160V96c0-26 18-46 40-46s40 20 40 46v64z" fill="#F4EBDD" fill-opacity=".1"/>'
        '<path d="M74 160v-60c0-16 12-30 26-30s26 14 26 30v60"/>'
        '<circle cx="88" cy="112" r="3" fill="#E6C77A"/><circle cx="112" cy="112" r="3" fill="#E6C77A"/>'
        '<circle cx="100" cy="128" r="3" fill="#E6C77A"/><path d="M48 160h104"/>')
(OUT / "logo-cafe-yasmine.svg").write_text(LOGO.format(light="#4A3020", dark="#1E120B", art=jasmine))
(OUT / "logo-dar-zahra.svg").write_text(LOGO.format(light="#2F3D33", dark="#141C16", art=arch))
print(len(DISHES), "dish illustrations and 2 logos written")
