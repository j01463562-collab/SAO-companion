# SAO Companion 1.3

A panel for SillyTavern that follows the Sword Art Online living world card. It reads the WORLD STATE and COMBAT panels that the card already writes. It never calls a model, adds nothing to the prompt, costs no tokens and works offline. All pictures and maps are inside this folder.

## New in 1.4.0: SillyTavern and Lumiverse, and a real window

- **One folder for both apps.** The same GitHub repository installs in SillyTavern and in Lumiverse.
- **It behaves like a window.** Drag it by its top, pull any edge or corner to resize it. Double-click the top to put it back. It remembers its place and size. Maps and picture windows do the same on a wide screen.

**Lumiverse:** Extensions → Install from Source → paste the link of your repository. It needs no permissions.
**SillyTavern:** Extensions → Install extension → paste the same link.

The files must lie at the top of the repository: `spindle.json` and `manifest.json` have to be visible on its first page, not inside a folder. If Lumiverse says "No spindle.json found", that is the reason.

## Install

1. Close SillyTavern.
2. Unzip, then put the folder `SAO-Companion` into `SillyTavern/data/default-user/extensions/`.
3. Start SillyTavern and open a chat with the SAO card. The panel is at the top right.

If you closed the panel, open it from the wand menu next to the message box: **SAO Companion**. **SAO map** in the same menu opens the big map.

## What it shows

- **You:** level, HP, MP, SP, wounds, gear, goal, skills and bag. The violet bar shows how close the next level is, and a note says when a skill point waits.
- **HP** is green, turns yellow at half and red at a fifth, like in the game.
- **MP** is hidden where a world has no magic (Aincrad, GGO). In the Underworld it is sacred power.
- **SP** is stamina for sword skills. In the Underworld it is will. In Unital Ring SP is hunger and a fourth bar, TP, is thirst.
- **Fight:** every enemy with picture, HP bars and what it is about to do.
- **Party:** level and bars of everyone who came along.
- **Place:** a picture of where you are. Every floor of the tower has one, with its look, its towns, what lives there and things to do. The boss and the events of the books are folded away under **Show spoilers**.
- **Small map:** the tower of Aincrad with a marker on your floor, or the map of the world you are in. Click it to enlarge. Zoom with the wheel, the buttons or two fingers, drag to move, click a pin to see that place. The tabs open the other worlds.
- **People:** a portrait for the current era, and the real-world look when the scene is in the real world. Click a face for every look and, for 27 characters, the outfits era by era, and floor by floor for the first eight floors.
- **Monsters and bosses:** look, attacks and weakness of 197 kinds.
- **Scene strip:** a small bar above each reply. Click it to look back at that moment.

## Good to know

- Use it with **SAO Living World 9.0** or any version from 7.0 on.
- Drag the panel by its top edge. The minus folds it into a small bar.
- If a place is recognised wrongly, open the gear and pick the right one. It is remembered.
- The two arrows on a character page change the picture and pin your choice for that chat.
- 38 minor characters have no official picture on the wiki and show their initial: Hafner, The children of the church, Lavik, Nirrnir Nachtoy, Kio, Myia, Cylon and Theano, Bouhroum, Kysarah the Ransacker, General N'ltzahh, Mortimer, The Walde family, Charlotte, Ayuha Furia, Dee Eye Ell, Lilpilin, Leazetta and Berche, Hainag, Cruiga Norlangarth and Zeppos, Phercy Arabel, Agumar Wesdarath VI, Lagi Quint, Friscoll, Mocri and Schulz, Magis, Viola and Dia, Kuro, Aga and Misha, Yzelma, Yael and the Bashin, Chett and the Patter, The Orniths, Hyme, Zarion and Needy, The Asuka Empire team, Vivi, Fire, Suuzaburou, Rei and the novelist, Torao Yashiro, Tochimori and Hishikawa.
- The books describe about 40 floors of Aincrad. The others are ours: the same towns, monsters and guardians as in the card. Their names appear on the tower when you zoom in.
- Please keep the picture folder to yourself. Sources are in CREDITS.md.
