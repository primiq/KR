// "What's new" on the main menu: the game's big additions, newest first. Every update worth telling players about gets an
// entry at the TOP of this list (a date, a headline, a few short lines). The newest entry's date also decides whether the
// menu button shows its "new" dot (until the player has opened the page).

export interface Update { date: string; title: string; items: string[] }

export const UPDATES: Update[] = [
    {
        date: "2027-01-31", title: "Clearer, bluer distance",
        items: [
            "The fog is no longer grey. Far trees and hills turn soft blue and melt into the sky behind them, and take on its warm colours at sunset.",
            "On the planet the air is thinner, so you see what is further off more clearly."
        ]
    },
    {
        date: "2027-01-30", title: "One Play button, in VR too",
        items: [
            "The separate VR buttons are gone. In a VR headset, press Play and the browser asks to start VR by itself.",
            "Leave VR and you are back at the menu. Resume takes you straight back in.",
            "Playing with a headset plugged into a computer? Turn on \"Play in the connected VR headset\" in Settings, once.",
            "Taking out a hatchet, or anything else, no longer freezes the picture for a moment, least of all in VR."
        ]
    },
  {
        date: "2027-01-29", title: "Ward lanterns",
        items: [
            "New at the workbench: the ward lantern. The Stalker does not come anywhere near its light.",
            "If its flame turns cold and blue, the Stalker is out there, looking at you.",
            "The Stalker now shows itself far off first, a thin shape on the horizon, before it ever comes close. A roof over your head keeps it away too.",
            "Nobody can hit it any more, and it still hurts nobody. It only watches.",
            "Ordinary lanterns have their glowing glass back."
        ]
    },
    {
        date: "2027-01-28", title: "Something to dive for",
        items: [
            "Pearl oysters and nautilus shells lie on the planet's sea floor. Take the submarine down beside one and press E to take it aboard.",
            "The submarine has four jars behind the seats, so you can see what you carry. Climb out at the surface and it comes with you.",
            "Some of the villagers will swap for them, and the old one pays in diamonds. New ones grow after two days.",
            "New at the workbench: reef markers. Press R at the controls to drop a glowing float and mark a place.",
            "On the planet, the driver's screen shows the finds and markers around you."
        ]
    },
  {
        date: "2027-01-27", title: "Build something for the whole village",
        items: [
            "Once all four of their houses stand, the villagers ask for something everybody can share. One thing at a time, and a board stands where it will be.",
            "First a well: fresh water to drink and fill your watering can with, right by their home.",
            "Then an orchard of six mango trees. You can pick four mangos there every day.",
            "Last a night light: a tower with a fire on top. It lights itself at dusk, and its glow shows you the way home from far off.",
            "Look at the board and press E to give what you have. Friends can all bring things to the same board."
        ]
    },
  {
        date: "2027-01-26", title: "Flower days, rain days, lantern nights",
        items: [
            "The planet has a little calendar now. It goes round every thirteen days: five flower days, four rain days, four lantern nights.",
            "On flower days every harvest gives you one more. On rain days it rains a lot, and crops grow faster.",
            "On lantern nights the villagers stay up by the fire, let glowing paper lanterns rise into the sky, and swap with you twice a day.",
            "Once the villagers have a house they put up strings round their camp, with flowers or lanterns on them. Ask them what days it is.",
        ],
    },
    {
        date: "2027-01-25", title: "Three old beacons on the far side",
        items: [
            "Somewhere round the other side of the planet stand three very old places: a tower of stones, a ring by the water, and three giants leaning together. Barkbeard remembers them: ask once the villagers have a house.",
            "Bring a lantern and light one. It burns for good, for everybody in your world, and you can see it from far away.",
            "A lit beacon is a place to rest: choose it, and you wake up by its fire instead of in your bed.",
            "Something new lies in each bowl every day, white moonflowers open round the fire at night, and the Stalker keeps its distance.",
        ],
    },
    {
        date: "2027-01-24", title: "The villagers remember you",
        items: [
            "Each villager now makes up their own mind about you. Talk to them, swap with them, build for them and they grow fonder of you, day by day. They tell you when you have become a friend.",
            "Bring them presents: set a rug, a lantern, a flower pot, a picture or a flower down by their house. They remember what you gave them, and bring it up later.",
            "Play along on your flute, guitar or drum while Pip plays. Pip will not forget it.",
            "Good friends do you a favour every day: Tuft can smell when rain is coming, Barkbeard knows where the ore is, Wren waters your plants, and the others keep something nice for you.",
            "Been away for a while? They are simply glad to see you.",
        ],
    },
    {
        date: "2027-01-23", title: "A house for the twins",
        items: [
            "The morning after their party, the twins come over and ask you for a house of their own, near the camp: a floor, walls all round, a doorway and a roof. The bubble over their heads shows what comes next.",
            "Finish it before midnight and they stay for good. They tell you their names, and there is a present for you.",
            "From then on they live like the other villagers: they work in a field of their own, plant flowers and trees, sit by the fire, sleep at home, come to see what you are doing, and swap things with you. And when Pip plays, they dance.",
            "Too late? They say goodbye at midnight, but you can find them in the dark again another night.",
        ],
    },
    {
        date: "2027-01-22", title: "The twins come to stay",
        items: [
            "The two sisters who sing in the dark no longer vanish when you come near. Walk up to them, press E, and hear what they have to say.",
            "On the planet you can invite them to the villagers' camp. The villagers wake up and come running: flower crowns, a fire, and Pip plays two songs on the flute while the twins dance.",
            "They stay for a whole day. They wander about with the villagers, sit by the fire, and have one more dance in the evening before they say goodbye.",
            "They look much better too, and friends see it all with you.",
        ],
    },
    {
        date: "2027-01-21", title: "The villagers keep farms",
        items: [
            "On the planet, build the villagers a house and they lay out a field beside it: two rows of crops with a path between. Every house gets its own.",
            "They look after it themselves: they dig, sow, water, harvest and sow again, each with their own little hoe and watering can.",
            "What they grow goes into a basket by their fire. Help yourself, just like the fish.",
            "You can water and harvest their fields too. They walk round houses and fields now, instead of straight through.",
        ],
    },
    {
        date: "2027-01-20", title: "Make a farm",
        items: [
            "Craft a hoe (10 wood, 6 stone, 4 fibre, no workbench needed) and hit open, grassy ground with it: each metre becomes a bed of soil. Beds line up into fields, on the island and on the planet.",
            "New ground often has something growing wild in it: potatoes first, then carrots, wheat, corn and pumpkins. Hold one, click the soil to plant it, and several come out.",
            "Crops grow by themselves, and on through the night while you sleep. In wet soil they grow twice as fast: craft a watering can and fill it at a spring, or wait for rain. When they are ripe, press E to harvest.",
            "Bake potatoes, roast corn and make bread on the campfire (three wheat make the dough), or toss a garden salad. The villagers swap for what you grow, too.",
            "Everything you plant is saved, and friends can work the same field with you.",
        ],
    },
    {
        date: "2027-01-19", title: "Pip plays the flute",
        items: ["On the planet, one of the little villagers has a flute. Some afternoons, and in the evening by the fire, Pip sits down and plays a tune you know: Ode to Joy, Greensleeves, Swan Lake, Twinkle Twinkle and seven more. It is a real recorded flute, and you hear it from where Pip is. Stand close to be told what it is called."],
    },
    {
        date: "2027-01-18", title: "Villagers talk in speech bubbles",
        items: ["What a villager says now stands in a bubble above its head, out in the world: look at it to read it. If it has more to say, press E to read on."],
    },
    {
        date: "2027-01-17", title: "Quiet villagers",
        items: ["The villagers no longer make beeping noises. They still wave, hop and tell you what they think, in words on the screen."],
    },
    {
        date: "2027-01-16", title: "Wooow!",
        items: [
            "Build, chop or craft near the villagers and now and then one of them walks over to see what you are doing, and says \"wooow!\"",
            "At night they sleep in their bed: all four snuggled up in one, or shared out if you build them more beds.",
            "The sound of the waves and the wind is now turned down to almost nothing.",
        ],
    },
    {
        date: "2027-01-15", title: "The villagers get busy",
        items: [
            "The little villagers on the planet now have jobs. They plant flowers around their home, and once they have a house, a new tree beside it about once a day.",
            "Pip and Tuft go fishing and carry their catch home to a bucket by the fire. Hungry? Look at the bucket and help yourself.",
            "They no longer ask to swap things before they have a home. Build them a house with a bed in it, and they are happy to trade.",
        ],
    },
    {
        date: "2027-01-14", title: "Smoother from the first step",
        items: [
            "No more stutter while you look around after pressing Play: everything is now properly prepared behind the loading screen.",
            "Tools and items are in your hand the moment you pick them, and cutting down a tree no longer freezes the game.",
            "Lighter on the graphics card at High. On very big screens, or when the card cannot keep up, the game draws a slightly softer picture to stay smooth. Pick a resolution yourself in Settings and it leaves it alone.",
        ],
    },
    {
        date: "2027-01-13", title: "The camera lens focuses properly",
        items: [
            "With the camera lens wide open, what you point at is sharp and the rest melts away. It locks on to one thing instead of landing between it and the background, and gets there faster.",
        ],
    },
    {
        date: "2027-01-12", title: "Build the villagers a village",
        items: [
            "The little villagers on the planet now want a house each. Build up to four near their shelter and they share them out: a real little village.",
            "They thank you. When a present shows over their heads, talk to one of them to take the gift. There are five to earn, and friends playing with you get their own.",
            "Swap things with them, once a day with each: talk to hear what they would like, and talk again to swap. Barkbeard sometimes parts with a diamond.",
        ],
    },
    {
        date: "2027-01-11", title: "Meet the little villagers",
        items: [
            "On the planet, four small creatures live under a shelter of sticks and leaves, a short walk from where you wake up: three Mosslings with moss and flowers on their heads, and Barkbeard, their old one with driftwood antlers and a braided beard.",
            "They cannot build. Talk to them and they ask for a house, one piece at a time: a foundation, walls, a doorway, a roof, then a bed and a lantern. The picture over their heads shows what they would like next.",
            "Once a house near the shelter is closed all round and has a roof, they move in. Friends playing with you can build it together.",
            "They wander, forage and wave at you by day, sit round their stones in the evening and sleep at night.",
        ],
    },
    {
        date: "2027-01-10", title: "A world that looks much more real",
        items: [
            "Trees have rough, cracked bark with lichen and moss, roots that grip the ground, and airy crowns with the sky showing through. Bushes grow wild instead of round.",
            "Every hit with an axe cuts a notch that grows until the tree breaks, with splinters and sawdust flying, and a stump with rings stays behind.",
            "A new sky: real clouds with soft shaded undersides, long sunsets, a deep blue hour, and moonlight you can find your way by.",
            "Clear shallows that slowly turn turquoise and blue, thin lines of foam washing up the beach, and moonlight glittering on the water.",
            "Layered rocks with ledges and moss, dead leaves and twigs under the trees, wet and dry sand with shells. On phones the grass covers the ground more evenly and flickers less.",
            "Your stone tools have worn handles, chipped stone and proper cord, and your hands look more natural and rest easily when empty.",
        ],
    },
    {
        date: "2027-01-09", title: "Steadier grass, trees and bushes",
        items: [
            "On phones and Low graphics, grass no longer sinks into the ground and vanishes as you walk up to it, and it flickers much less at the edge of the sand.",
            "Trees and bushes no longer jump into another shape as you come closer: they stay detailed further away, and one shape melts into the next.",
            "Flowers, ferns and the soft shadows under trees sit properly on the ground too.",
        ],
    },
    {
        date: "2027-01-08", title: "Into the undergrowth",
        items: [
            "Ferns and big-leaved plants grow in the shade of the tall trees, on the planet and the island.",
            "On High graphics, low sun sends beams of light past the trunks and through the leaves.",
            "The game runs much faster among the trees on High, and faster on Medium: shadows cost far less, and what lies behind a hill or deep under the sea is no longer drawn.",
        ],
    },
    {
        date: "2027-01-07", title: "A bigger view of the planet, through a real lens",
        items: [
            "You can see much further round the planet before it curves away. The walk round is as long as before, and from high up it is still a little ball.",
            "The compass shows the way home and how far it is: to your bed, or to your first beach until you have one.",
            "Clouds stay in their place over the land instead of travelling along with you, on the planet and the island.",
            "On High graphics the picture is taken through a camera lens: it focuses on what you look at, adjusts to the light and flares in the sun. Set the aperture, or turn it on or off, under Settings.",
            "Houses on the planet keep their shape as you walk about in them, and what you build, chop or hit is exactly what you point at.",
            "Cloud shadows drift over the planet's meadows, the grass grows in tall golden drifts and short green turf, and the distance fades into haze.",
        ],
    },
    {
        date: "2027-01-06", title: "A whole planet of your own",
        items: [
            "Pick Planet next to Island on the main menu: a tiny round world of long grass, palms and trees that you can walk right round in under four minutes.",
            "The ground, the sea and the lakes curve away over the horizon, with the same water, waves and reflections as the island.",
            "Everything comes with you: crafting, building, caves, animals, boats, diving, multiplayer and VR. The open sea and the Arctic stay on the island.",
            "The planet has its own save, so your island is safe. A friend's room code takes you to the right world by itself.",
        ],
    },
    {
        date: "2027-01-05", title: "Hands that really hold things",
        items: [
            "Your fingers and thumb now wrap around what you carry: stones, coconuts, logs, fish and everything else.",
            "In a headset, your hands follow the angle of your controllers, tool handles sit in your fist, and carried things rest in your hand.",
            "Your arms in a headset look real and always meet your hands; with some characters they used to shoot past them.",
        ],
    },
    {
        date: "2027-01-04", title: "A clearer view in VR",
        items: [
            "In a headset, your health bars and quick slots now sit in the lower left corner instead of near the middle of your view.",
        ],
    },
    {
        date: "2027-01-03", title: "Playing together works again",
        items: [
            "Fixed: a friend could join with your code and look connected, but you could not see each other. It happened most in headsets.",
            "A room now holds while someone's game is busy loading, starting VR, or stands still for a moment.",
            "If the connection drops, you go back into your friend's room by yourself instead of ending up in an empty one.",
        ],
    },
    {
        date: "2027-01-02", title: "A living sea floor",
        items: [
            "The sea bed is new: weathered rocks with weed and sand on them, tall leafy kelp, seagrass meadows, branching, knobbly and brain corals, sea fans, urchins, starfish and shells.",
            "Corals and starfish now show their own colours. Until now most of them were a plain grey.",
            "Look up while you dive: the sky shines in through a bright, rippling window overhead, and the surface around it mirrors the blue.",
            "The water is clearer and brighter to swim in, with sunlight playing over the rocks and corals as well as the sand.",
            "From the beach, the water past the reef's edge now falls away into deep blue instead of a grey band.",
        ],
    },
    {
        date: "2027-01-01", title: "Hands with real skin, trees with real boughs",
        items: [
            "Your hands have real skin: creases where the fingers bend, lines across the palm, veins and tendons on the back, wrinkled knuckles and proper fingernails, in every skin tone.",
            "Jungle trees are made of forking boughs that end in sprays of small leaves, with sky showing between them, instead of a few round clumps.",
            "Leaves no longer burn out to white when you look up at the sun through them.",
        ],
    },
    {
        date: "2026-12-31", title: "A sea you can see through, and real palm fronds",
        items: [
            "New water: clear turquoise shallows, sunlight rippling over the sand, fine ripples close up, broken reflections and softer, frothier foam.",
            "Palms have proper fronds with dozens of narrow leaflets, old ones hanging, dead ones brown, and they throw feathery shadows.",
            "Grass is made of fine blades instead of thick spikes, and it now lies in the shade when a tree stands over it.",
            "Bushes and trees have veined leaves, each its own shade of green.",
            "More natural light and colour: greens are no longer neon, and the sky and shadows are softer.",
        ],
    },
    {
        date: "2026-12-30", title: "A prettier island that runs lighter everywhere",
        items: [
            "Trees, grass and flowers are fuller: leafy crowns instead of smooth blobs, more grass around you, and distant trees that keep their shape.",
            "New ground: pale rippled sand, grass that creeps raggedly into the beach, bare earth on slopes and real rock on the hills. Boulders and the stones in your hand look like stone.",
            "The sea is clearer near the shore and mirrors the island properly, and the clouds, sunsets and nights are richer.",
            "Things you hold are better made: tools with bound grips, scaly fish, bark on the wood. Skin tones look right in every light.",
            "Much less work for your device: the game now draws the same beach in about a third of the steps on phones and Quest, and fewer still on computers.",
            "Less to download before you can play, and the menu opens far quicker the first time.",
            "The old castaway no longer has a gap at the hips when wearing long trousers.",
        ],
    },
    {
        date: "2026-12-29", title: "A fast menu, and thumbs the right way round",
        items: [
            "Opening the menu to craft no longer drags the game down. The moment it opens, the island behind it is kept as a still picture, so the game no longer draws the whole world under the menu every frame. Everything keeps running underneath, and the island is back the moment you close it.",
            "Your first-person hands were turned over, with the thumbs on the far side. Now the thumbs are on your side, wrapped round whatever you hold.",
        ],
    },
    {
        date: "2026-12-28", title: "Better hands, calmer running",
        items: [
            "The new first-person hands keep their natural shape now: proper thumbs, fingers the right length, and a fuller forearm. They still close round whatever you hold.",
            "Walking and running no longer shake your hands about so much: the bob follows a steadier stride and moves about half as far, and the view bounces less too.",
        ],
    },
    {
        date: "2026-12-27", title: "Realistic first-person hands",
        items: [
            "Your hands and forearms in first person are now a proper, realistic model, with shaped knuckles, fingers and thumbs, in your chosen skin tone.",
            "They close round everything you hold just like before: tool handles, rocks, coconuts, torches and the rest sit in your grip at the right size.",
            "The same hands show in VR, wrapped round your controllers.",
        ],
    },
    {
        date: "2026-12-26", title: "Livelier flamingos",
        items: [
            "Flamingos have a new look: a longer S-shaped neck, a hooked black-tipped bill, the wings folded neatly along the body, and black flight feathers that show when they open.",
            "They feed the way real ones do, with the body tipped forward and the head upside down in the water, sweeping it from side to side. They also rest on one leg with the head laid back on the body, preen, and stretch their wings.",
            "A flock now sticks together and drifts slowly along the shallows. Come near and they get wary: necks up, heads turning, honking as they walk away. Come closer and they run across the water, beating their wings, then fly off with necks stretched out and legs trailing, and land further along the shore.",
        ],
    },
    {
        date: "2026-12-25", title: "A lighter menu",
        items: [
            "The game no longer slows down while the menu is open. The island behind it is drawn less often (the menu covers most of it), and the menu still answers your mouse and fingers straight away.",
            "On big high-resolution screens the menu costs less to draw each time a button lights up under the mouse.",
        ],
    },
    {
        date: "2026-12-24", title: "Felled trees stay down, and softer far shadows",
        items: [
            "A tree you fell now stays lying where it landed instead of fading away. Chop the trunk for more wood, about half as much again as felling it gave you, until it is all gone. Aim anywhere along it: the prompt shows how much wood is left.",
            "Felled trees are shared with everyone on your island and kept when you save. One clears away by itself once a new tree has grown on its stump, and if too many are lying about, the oldest goes.",
            "Shadows now fade out softly into the distance instead of stopping at a hard line, so a far tree's shadow no longer shows up as a dark blob on an open hillside.",
        ],
    },
    {
        date: "2026-12-23", title: "Leafy green bushes, and sunlight through the leaves",
        items: [
            "Bushes are green and leafy again instead of dark round blobs: half their leaves were lit from the wrong side and came out almost black.",
            "Bushes come in more shades too: some yellow-green, some blue-green, so a hillside of them is not all one colour.",
            "Look towards the sun and the leaves glow: palm fronds, tree crowns, bushes and grass light up green-gold as the sunlight shines through them, most of all in the low evening and morning sun. Trunks stay solid.",
            "Fixed: meadows no longer turn a frosty white when you face a low sun. (The leaf sheen from the last update did that, so it is gone, and that also makes PCs a little faster.)",
        ],
    },
    {
        date: "2026-12-22", title: "No more flicker",
        items: [
            "Fixed: grass, trees and everything else no longer flicker lighter, darker and reddish as you move, and the game runs at its old speed again. The new edge smoothing that caused it is switched off for now; the smoothing you had before is back.",
        ],
    },
    {
        date: "2026-12-21", title: "Rain-soaked ground",
        items: [
            "Surfaces now differ in how they catch the light: dry sand is dull, the strip the waves wash is glossy, the grass and forest floor sit in between and bare rock is smoother still.",
            "After rain the island looks wet: sand and rock darken, a film of water makes them shine, puddles gleam on flat sand and rock, and the boulders turn glossy. It all dries out slowly once the sun is back.",
            "Leaves are a little glossier than before, while the bark on the trunks stays dry and dull.",
            "Slightly less work for the computer each frame: the grass, flowers and other scenery that never moves is no longer re-checked every frame.",
        ],
    },
    {
        date: "2026-12-20", title: "Smoother on phones, and no floating palms",
        items: [
            "Fixed: on phones the game no longer hitches every few seconds. The sky's light was being re-measured far too often and far too thoroughly, most of all while clouds rolled in, and the headset's wrist panel was quietly redrawn every frame even on phones, where it never shows.",
            "Fixed: palm trees on a far islet no longer hang over empty sea. An islet's trees and rocks now show only once the islet itself is drawn.",
        ],
    },
    {
        date: "2026-12-19", title: "The whole island on phones and headsets too",
        items: [
            "Phones, tablets and VR headsets now get the far trees, bushes and islet palms as pictures too (smaller ones, made for them): from the hilltop or a boat the island is covered in trees instead of thinning out to a bare hill.",
            "Their grass is fuller as well: beyond the grass at your feet, each tuft is a small clump, at about the same cost.",
            "Settings > Graphics > Far trees switches it off on any device.",
            "Fixed: grass no longer pops up in patches as you walk. Out to 40 m it is now all real grass, the same everywhere, and where the far grass takes over it fades in blade by blade instead of switching at once.",
            "Fixed on phones and headsets too: the grass no longer thins out near you and fills back in a few steps away, so walking through a meadow it just stays put.",
        ],
    },
    {
        date: "2026-12-18", title: "See the whole island, and lusher meadows (PC)",
        items: [
            "On a PC at Medium or High quality, far away palms and jungle trees are now drawn as lifelike pictures of themselves, lit by the same sun, moon and sky as the real trees. They cost almost nothing to draw, so the whole island's trees stay in view: from the far beach, the hilltop or a raft out at sea, the island no longer thins out in the distance.",
            "Up close nothing changes: you only ever touch the real trees. Settings > Graphics > Far trees switches it off. Headsets, phones, tablets and Low quality are unchanged.",
            "Fixed: the far trees no longer have a pale, whitish edge round them, and their trunks match the real ones.",
            "Lusher meadows (PC): past the grass right round your feet, each tuft is now a whole clump of grass, so the hillsides look thick and green instead of patchy, and it costs half as much to draw. The grass you walk through is still the real thing.",
            "The grass round your feet is now just as thick as the meadow beyond it, so there is no longer a step where the near grass meets the far.",
            "Bushes far away, and the palms on the little islands out at sea, now also stay in view as pictures: from a boat you can see an islet's palms from almost a kilometre away.",
        ],
    },
    {
        date: "2026-12-17", title: "A better-looking island, and first steps for newcomers",
        items: [
            "The ground under the grass is now a proper green lawn instead of dark soil, so the meadows and the jungle floor look lush by day and no longer glow oddly at night.",
            "Sunsets are fixed: the sky used to turn almost black while the sun was still up. Now it stays bright and warm until the sun goes down, then fades through a deep blue dusk into the night.",
            "The sea is calmer to look at in the distance: the far glitter no longer crawls with speckles, and the sun lays a soft path across the water.",
            "By day you now hear a soft breeze in the palms, coming and going in slow gusts.",
            "New players get a small First steps card: gather, craft a hatchet, light a campfire, build a workbench, make a bed, and set out to sea. It ticks itself off as you go, and you can close it any time.",
            "The map now zooms out past the island to the whole sea: the islets and wrecks, the drift ice, the icebergs, the Arctic and its ice wall (and the Ice Gate, once you have found it). Opened out at sea it shows the icebergs round you. Press Whole sea to see everything at once.",
            "Penguins huddle properly now, packed shoulder to shoulder. And when you land in the Arctic, the ground under you is drawn first (it used to wait for the melt pools round about).",
            "On phones and tablets: the flute now shows its eight notes as buttons (hold one to play it), the guitar's chord button appears while you hold it, and with the phone on its side the map, bag and menu buttons sit in a row along the top, clear of the jump button.",
            "Players with the Bora body now show their armour to everyone (it used to be invisible on him).",
        ],
    },
    {
        date: "2026-12-16", title: "A faster way north, and treasure in and on the ice",
        items: [
            "Past the islets a strong ocean current now carries every boat and raft along, up to three times as fast. The long sail to the Arctic (and home again) takes a fraction of the time.",
            "Some of the big icebergs hide a secret: a hole in their foot under the water, with a blue glow shining up out of it (look for the shimmer on the surface).",
            "Dive down and swim into the hole: you come up in a grotto inside the ice, with icicles, glowing crystals and a treasure chest. Dive back down through the pool to swim out.",
            "The big flat-topped icebergs now each have a ramp of ice down one side into the sea: swim or row up to its foot and walk right up onto the top.",
            "On top of about half of them, an explorer camped long ago: a tent, a flag, a cold campfire, a sled of crates, and a treasure chest left behind.",
        ],
    },
    {
        date: "2026-12-15", title: "The Ice Gate and a hidden Christmas village",
        items: [
            "Sail north to the Arctic and go ashore: the ice coast now slopes gently down into the sea, so you can step off your raft and walk straight up onto the land.",
            "Head inland and look out for wooden signs saying ICE GATE. They lead to a wall of ice that goes on as far as the eye can see, and a giant gate carved into it.",
            "Walk up to the gate's doors and you go through, into a snowy Christmas village hidden behind the ice: cute painted houses you can walk into (a fire in every hearth), lanterns along the paths, snowmen, Christmas trees with coloured lights and presents underneath, a great tree in the village square, and the main path leading to the biggest house of all: Santa's.",
            "It glows at night. Walk back out through the gate behind you to return to the Arctic.",
        ],
    },
    {
        date: "2026-12-14", title: "Butterfly power and real-looking icebergs",
        items: [
            "New at the workbench: the Raft Engine (6 metal, 4 wood, 6 fibre, 3 berries). A big water bottle full of butterflies on a stand of humming tech, tubes and wires. Set it on your raft facing the way you want to go and press E: the butterflies beat their wings and push the raft along, no rowing needed.",
            "Take the oar to steer while the engine pushes. Press E again to switch it off and the raft glides to a stop. Everybody aboard sees the butterflies at work.",
            "Icebergs now look like real ice: snow-white tops, pale blue walls with deep blue veins and layers, a bright turquoise band where the waves wear at them, and deep blue fading to navy under the water.",
            "Light seems to shine through their edges, and at night they glow a cold blue.",
        ],
    },
    {
        date: "2026-12-13", title: "Smoother sailing",
        items: [
            "A raft that is not a plain rectangle (one you have built out to the side) no longer cuts a hole in the water next to it, where you could see the sea floor.",
            "Sailing is quieter: the random creak every few seconds, which sounded like the boat hitting something, is gone. You still hear the water against the hull.",
        ],
    },
    {
        date: "2026-12-12", title: "Your own settings",
        items: [
            "Settings > Sound now has sliders for the master volume, the music and the voices.",
            "Settings > Controls: look speed (mouse and touch), field of view, invert up and down, and Reduce camera motion, which turns off the view bobbing and the screen shaking.",
            "Everything applies as you change it and is remembered.",
            "Settings > Credits lists what the game is made with.",
            "The Your castaway screen is tidier: its choices are grouped into Body, Head and Clothes, and the beard choice only shows for Bora.",
        ],
    },
    {
        date: "2026-12-11", title: "Meet Bob the plumber",
        items: [
            "Two red stones at the druid circle now summon Bob, a cheerful plumber in a teal cap with a big wrench. He leads you to the warp pipe and its secret level, just as before.",
            "The summoning has a new, darker drone, and Bob says hello in his own words.",
        ],
    },
    {
        date: "2026-12-10", title: "Install it on your phone",
        items: [
            "On a phone or tablet you can now add the game to your home screen (your browser's menu, Install or Add to home screen). It then opens full screen, without the browser's bars.",
            "The game downloads less: the developers' test scene is no longer sent with it, and the music is smaller.",
        ],
    },
    {
        date: "2026-12-09", title: "Fewer surprises",
        items: [
            "If something goes wrong in the game, a small bar now says so, with Reload and Copy details (to send to the developer), instead of a wall of developer text.",
            "Playing with friends on different versions of the game? Whoever is behind is now told to reload the page. And when a new version comes out while you play, the game says so once (it never reloads by itself).",
            "Settings > Privacy: the game can send anonymous usage data (which kind of device, quality, sessions, errors) to help make it better. No names, chat or pictures. Switch it off there at any time.",
        ],
    },
    {
        date: "2026-12-08", title: "Your island is safer",
        items: [
            "Every save keeps the one before it: if a save is ever damaged, the game loads the previous one and tells you.",
            "If your browser runs out of room, the game tells you instead of failing quietly (and keeps your island without the paintings' pictures if that is what fits).",
            "Settings has a new Your island section: when it was last saved, and Export save / Import save to keep your island as a file or move it to another browser.",
        ],
    },
    {
        date: "2026-12-07", title: "Bora holds things properly",
        items: [
            "Bora's hands now close round whatever you hold: the thumb over the handle of an axe, a pickaxe, a torch or a fishing rod, the fingers round a log, a fish or a stone, the palm under a coconut or berries.",
            "Bent fingers, thumbs and elbows on Bora are lit the way they face, so they no longer look dark and flat.",
        ],
    },
    {
        date: "2026-12-06", title: "Bora's own hands",
        items: [
            "Playing Bora, the arms and hands you see in front of you are his, tattoos and all, gripping every tool and doing every move as before.",
            "In a headset your hands are Bora's: his fingers close as you squeeze the grip and the trigger, tools sit in his hand, and other players see his arms reach where your hands are.",
            "Bora's skin now matches the tone you pick exactly.",
        ],
    },
    {
        date: "2026-12-05", title: "Bora gets dressed",
        items: [
            "Bora now wears everything the classic castaway can: T-shirt, sleeveless top or camp shirt, trousers or his shorts, boots or sandals, the sun hat, shades, a scarf, a rucksack or a satchel.",
            "His clothes are made to fit him and move with him as he walks, swims and works.",
        ],
    },
    {
        date: "2026-12-04", title: "A new castaway: Bora",
        items: [
            "Character now has a Body choice: the classic castaway, or Bora, an old islander with white hair, a beard and tattoos.",
            "Choose his hair colour, skin tone, a full, short or no beard, and the colour of his shorts (Trouser colour). Everyone in the game sees him as you chose him.",
            "He walks, swims, sits and swings tools like everyone else. Shirts, trousers, hats and bags for Bora are on their way.",
        ],
    },
    {
        date: "2026-12-03", title: "A livelier sky, a raft that rows in the water",
        items: [
            "The clouds gather in banks with wide spells of clear blue between them, the weather drifts between fair and cloudier over time, the big clouds are grey underneath and bright on top, and thin high streaks of cirrus cross the sky.",
            "The raft's oar now reaches well down into the water.",
            "Rafts and boats leave a wake of rings in the water behind them as they move, just like you do when wading.",
        ],
    },
    {
        date: "2026-12-02", title: "Swipe through the crafting list",
        items: [
            "On a phone or tablet, swipe up and down anywhere on the crafting list to scroll it (no more aiming for the scroll bar). A swipe never crafts the row it started on.",
            "Edge smoothing (FXAA) is back on by default on the phone settings.",
        ],
    },
    {
        date: "2026-12-01", title: "Quieter birds, a tidier Settings page",
        items: [
            "No more beep-beep-beep from birds you could not see: the little birds hidden in the trees no longer sing. They still flutter off when you come close.",
            "The Settings page fits phone screens again: its options stack in one column when two do not fit.",
        ],
    },
    {
        date: "2026-11-30", title: "Phones start again",
        items: [
            "Fixed the game freezing on its first frame on phones and tablets: the warm-up before Play no longer looks all round at once there, and edge smoothing is off by default on the phone settings (you can still turn it on in Graphics).",
        ],
    },
    {
        date: "2026-11-29", title: "Lighter on phones",
        items: [
            "The islets' trees and rocks are only made once you sail near them, so the game needs much less memory at the start. This should stop the freeze or black screen some phones showed after pressing Play.",
        ],
    },
    {
        date: "2026-11-28", title: "Supplies in the Arctic",
        items: [
            "Frozen logs lie about on the Arctic's snow: pick them up for wood, so you can keep a fire going up north.",
            "You will find frozen meat out there too. It is no good raw: thaw and cook it on a campfire.",
            "What you take comes back after a while, so the Arctic never runs dry.",
        ],
    },
    {
        date: "2026-11-27", title: "Stock up on the islets, a real storm at sea",
        items: [
            "The little islets out at sea now grow real palm trees, just like the island's: fell them for wood. The bigger islets have a good stand of them, with boulders to mine and now and then a seam of metal ore.",
            "Coconuts lie under the islet palms (and a felled palm drops more), so a long voyage can top up on food and drink.",
            "Waves no longer wash across your raft's deck: the sea stays below the logs, however rough it gets.",
            "The storm past the reef is a proper storm now: the sky goes black as the waves build, the sea darkens with it, and lightning and thunder come thick and fast.",
            "Fixed a strange see-through look on wave crests taller than your eyes.",
        ],
    },
    {
        date: "2026-11-26", title: "A readable menu, a smoother start",
        items: [
            "The menu on a PC is bigger on large screens and its buttons finally have proper, readable labels (in VR too).",
            "Before Play is offered the game now takes a look all round your spot and opens the menu once behind the loading screen, so the first seconds of play and the first time you open the menu run smoothly.",
            "The version number shows on the main menu straight away.",
        ],
    },
    {
        date: "2026-11-25", title: "Swim anywhere",
        items: [
            "You can swim anywhere on the sea now: from a wreck back to your raft, out to an islet, wherever you like. (Swimming out past the reef without a boat still brings the storm.)",
        ],
    },
    {
        date: "2026-11-24", title: "Mouse look fixed",
        items: [
            "Mouse look works again in Edge and Chrome. The game no longer switches to fullscreen by itself (that was taking the mouse away again).",
            "Want Ctrl+W to stay in the game? Turn on \"Fullscreen while playing\" in Settings: in fullscreen the game keeps those keys. Otherwise the browser asks before the tab closes.",
        ],
    },
    {
        date: "2026-11-23", title: "Faster rafts, solid reefs",
        items: [
            "Rafts row half as fast again: the open sea is a lot less of a slog.",
            "Shipwrecks lie on real reefs now, a sandy shelf you can swim down to, and the sea floor goes on under you wherever you sail: nothing floats in the deep any more.",
            "If your computer resets its graphics (it can happen when you switch away or take a screenshot), the game saves, tells you, and reloads by itself instead of freezing. If loading ever gets stuck, the loading screen tells you what to do.",
        ],
    },
    {
        date: "2026-11-22", title: "Smoother start, safer keys",
        items: [
            "The loading screen now waits until everything round you is built and running smoothly before it offers Play: no more stutter in your first seconds.",
            "On a PC the game goes fullscreen when you play and keeps the keys for itself, so Ctrl+W (crouching forward) no longer closes the tab. If the tab is about to close anyway, the browser asks first.",
        ],
    },
    {
        date: "2026-11-21", title: "Raft fixes",
        items: [
            "The compass on your raft is always recognised, for every player and after loading a save, so the storm past the reef can't sweep you away when you have one aboard.",
            "Furnaces, workbenches and other stone or wooden things set on a raft keep their look as you sail: no more textures sliding over them.",
        ],
    },
    {
        date: "2026-11-20", title: "Sail any way you like",
        items: [
            "No more invisible wall: sail away from the island in any direction. Whichever way you go you meet the same journey: the storm past the reef, the islets and wrecks, drift ice, the icebergs and their storm, and in the end the Arctic, which now rings the whole sea.",
            "The storm past the reef lasts longer: a good 200 metres of rough sea before it eases.",
            "No more messages telling you the storms are easing: the sky and the sea show it.",
        ],
    },
    {
        date: "2026-11-19", title: "A tidier crafting menu",
        items: [
            "Everything you can make by hand, without a workbench, is now listed first as Essentials. The workbench recipes follow, by kind.",
        ],
    },
    {
        date: "2026-11-18", title: "Music, and a storm among the icebergs",
        items: [
            "A new instrument: the Flute. In VR bring it to your lips and squeeze the right trigger to blow (softly or hard); X, Y and the left trigger are your fingers for eight notes, the left grip plays higher. On a screen hold the mouse button and press 1-8. Everybody hears you play.",
            "The guitar sounds much better: a real wooden body, a soft room round it, gentle strums mellow and hard ones bright.",
            "The drum answers how you play it: a soft tap is a quiet thud, a slam a big boom, and hitting nearer the rim rings higher, so you can play a tune on it.",
            "Sailing north, a second storm blows up as you reach the big icebergs and clears before the Arctic. On the way home you meet it again.",
        ],
    },
    {
        date: "2026-11-17", title: "Fly your own flag",
        items: [
            "Craft a Flag at the workbench: a tall pole flying a white flag. Set it up anywhere, on your raft or boat too, and sail away under it.",
            "Press E on it to paint your own flag, just like a picture (in VR, paint straight onto the cloth). Everybody sees it, and it is saved with your world.",
        ],
    },
    {
        date: "2026-11-16", title: "Into the frozen north",
        items: [
            "Sail north past the islets (follow the N on your compass) and the air turns cold. First little floes of drift ice, then icebergs: sharp peaks with huge white bulks hidden under the water, and flat-topped bergs taller than a house. Steer between them, they are solid!",
            "Keep going, a long way, and you reach the Arctic: ice cliffs, a snowy plateau, deep blue crevices and clear melt pools you can drink from.",
            "Penguins live along its shore, huddled together with their fluffy grey chicks. They are friendly: walk up and they look up at you, flap and call.",
            "It snows up there, and the ice glints and glows blue in the sun. The way home is always back south: the little house on your compass shows it.",
        ],
    },
    {
        date: "2026-11-15", title: "The compass and the open sea",
        items: [
            "Craft a Compass at the workbench and set it on your raft or boat. Its card always points north, a little red house shows the way home, and a screen says how far the island is.",
            "With a compass aboard, the storm past the reef no longer ends your trip: hold your course and it blows itself out, the sun comes back and the sea calms down.",
            "Out on the open sea: small islets with palms, rocks and sometimes a buried chest, and old shipwrecks on the reefs with treasure in the hold. Swim up to a chest and press E.",
            "Seagulls wheel over the islets, whales come by now and then, and the weather out there turns rough and calm like it does at home.",
        ],
    },
    {
        date: "2026-11-14", title: "The deep, smoother edges and the sub",
        items: [
            "Smooth edges: a new anti-aliasing setting in Graphics (off, FXAA, MSAA 4x or max). High uses max.",
            "Deep sea creatures fade in and out instead of popping up, and their lights really glow in the dark.",
            "The drifting specks in the water stay dim in the dark and only light up in a floodlight's beam, and never float inside a submarine.",
            "Explore the deep as far as you like. The driver's screen shows your depth in metres.",
            "A surfaced submarine rides a little higher: through the top of the window you see the sky and the sea, below the waterline the water.",
            "Placing a submarine finds the nearest water deep enough along where you aim, so the preview goes green.",
            "Other players' hammering and mining sounds come from where they are. Menus no longer leave your body behind in a submarine.",
            "VR: hands join up with the arms. Ctrl and Shift no longer trigger browser shortcuts while you drive.",
        ],
    },
    {
        date: "2026-11-13", title: "Butterflies and better flowers",
        items: [
            "Butterflies in many colours flutter about the island by day, and settle on the grass now and then.",
            "Hibiscus grows as a little shrub with woody stems and big open flowers; poppies open wide with their black middles.",
            "Rafts: the preview turns green where a raft or a piece can go and red where it can't, and building on a raft no longer stalls.",
            "A tidier furnace view: its fuel and slots in one card, what goes in and what comes out, and your bag in one place with your gear beside it.",
            "Crafting cards fit every ingredient, even for the submarine.",
        ],
    },
    {
        date: "2026-11-12", title: "Fuel, gear and fixes",
        items: [
            "Furnaces and campfires show their fuel in the menu, with +1 Wood and +1 Coal buttons to feed them from your bag.",
            "Gear slots in the bag: see your helmet, chest and legs armour and how much they protect you; wear or take off from there.",
            "Torches, lanterns and fires stay lit and glowing from far away: you can see your house at night across the island.",
            "Desert: sand you heap or dig keeps its shape however far you walk away. Sandstorms now last about half a minute.",
            "The parachute and its readout go away when you land. The menu is a sensible size on big screens, and the Graphics page no longer shows over the Map.",
            "Windows: no more flicker where the frame meets the wall.",
        ],
    },
    {
        date: "2026-11-11", title: "Smoother, and a clearer menu",
        items: [
            "Runs much faster on high settings: the sea's reflection and the shadows no longer draw what they can't see, and far less work is redone every frame.",
            "On a computer or phone the menu is a flat, bright panel on the screen, the same however you are looking.",
            "Windows no longer flicker round their frames.",
            "VR: other players now see your tool exactly as you hold it, pointing and tilting with your hand.",
            "VR: the heads-up display (vitals, hotbar, hints) is sharper, bigger, nearer the middle of your view and turned to face you, with brighter, clearer text.",
        ],
    },
    {
        date: "2026-11-10", title: "The deep",
        items: [
            "Past the reef the sea floor now drops down a wall into the abyss, about 100 m deep, where the daylight dies away to black.",
            "Submarines have floodlights at the bow and stern: press the button at the top left of the console to switch them on.",
            "Deep sea life that glows in the dark: lantern fish, jellyfish, squid and anglerfish.",
            "VR: drive the submarine with the sticks. The left stick takes it up and down and slides it sideways, the right stick steers and drives it.",
            "Treasure chests lie on the floor of the abyss. Bring the submarine close and anyone inside can press E to loot it. They fill up again after a while.",
        ],
    },
    {
        date: "2026-11-09", title: "Submarines, and homes on rafts",
        items: [
            "Build a submarine at the workbench and put it in deep water: a yellow sub with a glass dome, four seats and a hatch on top.",
            "Climb in at the surface and everybody gets a seat. The driver sails it from the console and takes it down to the reef and back up. Deep down, the storm can't reach you.",
            "Rafts: no more gap under the walls. Beds, doors, pictures, torches on the railing posts, lanterns under an upper floor and the rest all work on a raft and sail with it.",
        ],
    },
    {
        date: "2026-11-08", title: "Rafts",
        items: [
            "Craft a raft from wood and fiber (no workbench needed) and put it on the sea.",
            "Build on it with the building plan like on land: more raft sections, walls, doorways, windows, railings, a floor above and stairs up to it.",
            "Steer it with the oar at the back. Sail too far out and the storm comes for it; after the giant wave it washes up off the beach, ready to go again.",
            "Fixes: the rug shows its pattern, big houses run much smoother, raised pools no longer open a hole in the ground, the desert ground shows on Quest, the VR pointer shows over the menu, the host's dropped items show for everyone, and legs stand still on a moving boat.",
        ],
    },
    {
        date: "2026-11-06", title: "Swim in the lava",
        items: [
            "Floris Lava: fall in and you can swim in the lava - dive under and everything glows orange.",
            "The lava and its geysers no longer hurt you. Only the eruption does.",
        ],
    },
    {
        date: "2026-11-04", title: "Floris Lava, sand worms and one menu everywhere",
        items: [
            "New door in the secret room: Floris Lava. Climb a jumping course up the walls of a volcano's caldera while the lava rises.",
            "Press START at the bottom; stop your clock in the research station at the top. Everybody sees everybody's times.",
            "Escape in the rescue helicopter and watch the volcano blow into a mushroom cloud. Ledges to fall onto, a board of results in the secret room.",
            "The Desert: far out in the dunes, giant sand worms burst out of the sand and dive back in.",
            "The VR menu board (Bag, Craft, Map, Chat, Multiplayer, Graphics) is now the menu on desktop and mobile too.",
            "VR arms move like arms: elbows, shoulders and chest follow your hands.",
            "The loading screen stays until the game runs smoothly; darker nights; no more flickering wood on buildings.",
        ],
    },
    {
        date: "2026-11-03", title: "A new look for the menu board",
        items: [
            "Crafting in two columns of cards, with what you have and what you need at a glance.",
            "Cleaner Bag tab with your hotbar marked; the Menu tab is now Multiplayer.",
            "A much smaller download and a faster start.",
        ],
    },
    {
        date: "2026-11-01", title: "Oasis life, pools and a classier secret room",
        items: [
            "The Desert: sandstorms (shelter in your buildings), drinking at the oasis, a lush lawn, big holes dug fast.",
            "Deep pools filled with sea water, and level ground under buildings in the desert.",
            "The secret room is now a long, grand hallway with room for more doors.",
            "A guitar with real strings to pick or strum in VR; flamingos that walk about.",
            "VR: easier boarding, boats you can walk on, better hands, held items and a red pointer.",
            "Friends can rejoin cleanly, and the room carries on if the host leaves.",
        ],
    },
    {
        date: "2026-10-31", title: "The Desert",
        items: [
            "New door in the secret room: an oasis in endless dunes. Dig channels to bring water out and turn the sand green; plant saplings on the green.",
            "Sun loungers and a drum to build.",
            "A new main menu with graphics settings, on screen and in VR.",
            "Open the island you are playing to friends from any device; multiplayer in a headset goes straight into VR.",
            "VR: your own hands and an easy wrist menu.",
        ],
    },
    {
        date: "2026-10-30", title: "Storms and a richer island",
        items: [
            "Storms you can watch build out at sea, and a giant wave you see coming.",
            "Granite boulders, shining metal ore, leafy bushes with berries.",
            "Railings with torches; see your own body when you look down.",
            "Runs much better on standalone headsets like the Quest.",
        ],
    },
    {
        date: "2026-10-29", title: "Castaway arrives",
        items: [
            "Survive on a tropical island: gather, craft, build, fish, cook and sleep - alone or with friends, on screen or in VR.",
            "Wildlife, weather, caves to dig into, shipwrecks with chests, sailing boats and the storm at sea.",
            "The secret room and its doors: the airstrip, the cat house, Hideaway Isle, the Chamber of Tiles, Banana or Salmon, Locations, and the cloud-door skydive.",
            "The stone circle, Bob's warp pipe, the alien invasion, the giant water slide - and paint pictures to hang on your walls.",
        ],
    },
];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const nice = (d: string) => { const [y, m, day] = d.split("-").map(Number); return `${day} ${MONTHS[m - 1]} ${y}`; };

/** fill the "What's new" page */
export function renderWhatsNew(el: HTMLElement) {
    el.textContent = "";
    UPDATES.forEach((u, i) => {
        const card = document.createElement("article");
        card.className = "wn-entry" + (i === 0 ? " latest" : "");
        const h = document.createElement("div");
        h.className = "wn-head";
        const date = document.createElement("span"); date.className = "wn-date"; date.textContent = nice(u.date);
        const t = document.createElement("h3"); t.textContent = u.title;
        h.append(date, t);
        const ul = document.createElement("ul");
        for (const it of u.items) { const li = document.createElement("li"); li.textContent = it; ul.appendChild(li); }
        card.append(h, ul);
        el.appendChild(card);
    });
}

/** the newest update's date (the button's "new" dot shows until the player has seen it) */
export const LATEST = UPDATES[0].date;
