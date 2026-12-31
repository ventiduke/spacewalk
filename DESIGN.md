# Design

A physics sandbox for a future multiplayer game: coworkers on a spacewalk, repairing a station and mostly making things worse. It rests on physics, silliness and epic views of space.

**Question for this prototype:** is it fun to move around and mess with things in zero-g?

**Core rule:** everything you do pushes you back. Every force goes to both bodies, equal and opposite. The station too: it is a loose body of 60 tonnes, not a fixed one.

**Not now:** multiplayer, levels, scoring, air supply, final art. One basic objective was asked for after the fourth playtest.

## Steps

1. Movement: hands, kick, rotation, two trusses, loose things. **Rebuilt after the first playtest, waiting for the second**
2. Lines: tether, rail strap, limp coworker, grapple gun. **Built, waiting for a playtest**
3. First visual pass: sun, shadows, stars, Earth, lamp. **Built.** Second pass towards real photographs of a space station, slightly futuristic: suit, station with a ring, surfaces, light. **Built, waiting for the user's view**
4. Gadgets: jet pack, grav boots, wrench and bolt. **Built, waiting for a playtest**
5. Machines, one at a time: mechanical arm **built, waiting for a playtest**; mini ship and exo loader not started

Later ideas: meteorites, suit punctures that act as thrusters, voice along tethers, debris storms, day and night.

## First playtest, 2026-12-30

The user said: the kick was too strong and worked in any direction, when it should come from the feet; third person instead of first; W A S D while gripping did not feel right, it should be grabbing hand over hand, pushing and pulling; more things should be grabbable; a grapple gun that knocks you back when fired; and it should feel like real physics.

## Choices made while building

Change any of these if they do not feel good.

- **Limbs only push.** Hands and legs never set a speed or a place. They push with limited force, and the same push goes to what they hold.
- **Hands** need a moment to travel. Holding the button draws you in to a bent arm. A direction key makes the free hand reach that way and the holding arm haul you that way, so climbing is one key and two alternating buttons. Part of every pull swings the body.
- **Everything can be grabbed.** Changed after the fourth playtest, see below. Rails come first, then other structure. Small loose things only when you look at them.
- **The jump comes from the feet.** Holding the key hooks the boots onto something close, crouches and swings the body in line with the crosshair, which takes about a second. Letting go pushes from the feet through the body, over half a metre. Let go early and you leave crooked. Flat surfaces only allow about 55 degrees from straight off. In flight, holding the key swings the legs towards what is ahead, to land on.
- **The camera is steady** while the body tumbles. V still gives the helmet view.
- **Grapple gun:** the hook weighs 1.6 kg and leaves at 20 m/s, so firing costs you about 0.3 m/s and some spin. It also hits what it lands on. The line is on the harness, so the gun can be put away and both hands used.
- **Only two things break the core rule.** Turning yourself in open space, which is weak, and the station slowly returning to its place. The second has a switch in the sliders.
- **Heavy or light.** Things under 60 kg are carried in the hand. Heavier ones you hang on to.
- **Catching** has three outcomes. Below 2.5 m/s it is clean. Up to 5.5 m/s it holds, but the arm goes limp for a moment and you swing. Above that the hand is torn off, you spin, and the hand is numb for 0.7 s. A full jump is 3.4 m/s. Reeling yourself in can go faster.
- **For half a second after a jump** you slip past what you pushed off. Before that, almost every jump tripped over the truss.
- **The tether bends around things** and presses on them, so you can swing around a truss or wind yourself up.

## Second playtest

The user said: it feels better; you should be able to grab the tether and pull yourself along it, with the same force on what it is tied to; the astronaut looked flimsy and unrealistic; the look should be realistic, after photographs of the International Space Station, with a slightly futuristic twist. Two reference pictures: a station with a ring, and a sheet for a slim spacesuit.

- **Pulling on the rope:** each hand takes the rope at the end of its reach and bends its arm with limited force (the same arm strength as climbing). The rope carries that force to the other end, round every bend. Behind the hands the harness takes up the slack.
- **Not tipping over:** the arms lead the rope up to 28 cm past the body's middle, on whichever side turns the body head first. It is still one pull, equal at both ends.
- **The big station** is one solid body of 300 tonnes, about 30 m beyond truss B. All of it can be hooked, held and climbed.
- **No model files.** Shapes and surfaces are made in code, so sizes match the physics and the download stays small. Surfaces have a real size in metres.
- **The lamp sits on the helmet**, not on the camera. On the camera it washed out your own back.

## Third request: gadgets, more realism, a robot arm

- **Jet pack:** bursts of at most 0.7 s, and a tank worth about 14 m/s in all. The gas leaves at the pack, so a burst also turns you a little, and it pushes what is behind you.
- **Grav boots:** magnets pull the soles to large structures within 1.1 m. One foot stays planted while the other steps, half a second each. A hard yank breaks the hold. On a truss you stand on the outside, never in it. Small steps can miss, and it says so.
- **Wrench:** whatever turns the bolt turns you the other way, so hold on with the other hand or use the boots. A panel comes off when its bolts are out. Two panels in the yard, and one hides something.
- **Robot arm:** 7 m long, on truss A. You steer the hand and the joints follow. It pushes at most 2,200 N, so 200 kg moves easily and 5 tonnes slowly, and truss A moves the other way. Your own body stays where it is, holding on to whatever it held.
- **Earth:** clouds in towers and wisps with shadows, coasts, shallow water, mountains and sun glint. All calculated in the graphics card. It is drawn last, so hidden parts cost nothing.
- **Light:** the glare around the sun is part of the sky. A camera glow over the whole picture was tried and taken out: it doubled the time per frame.
- **Suit:** pads only on the outside of elbows and front of knees, and jet nozzles on the pack.

## Third playtest

The user said: looking good; the boots should only work on flat metal; keeping a hand on a rail and alternating hands is fun, but nothing makes it the best way to play, because letting go costs nothing. Ideas: more drift or solar wind, or a station that turns or moves suddenly.

- **Grav boots** hold on to flat metal only: tread plates on both trusses and the bare metal boxes of the big station. Not to tubes, insulation or hulls, and not to the thin edge of a plate.
- **A faulty thruster instead of solar wind.** Real solar wind is far too weak to feel, so it would be an invisible hand. When the station itself is shoved, nobody is pushed: whoever is not attached stays behind. It also gives the crew something to repair later.
- **Jolts** come without warning, about every 15 seconds. The station moves about 2 m. One hand is enough, no hand leaves you behind.
- **Surges** are every third shove, after 2.6 seconds of flashing lamps. The station moves about 4 m. It takes two hands, or planted boots. With one hand you slip, but you can catch the rail again if you are quick. The strap still catches you.
- All parts of the station move alike, so the gaps stay. Shoves lean back towards the start, so loose things are not lost for good.
- **The one rule that is not pure physics:** a single hand holds at most 330 N during a shove. Catching and climbing are not affected.

## Fourth playtest: balance, and a job

The user said: too many hand holds and tether points; tether points should be few and clearly marked, like the yellow rails; few hand holds on flat surfaces; the grapple gun should have a few charges or fewer places to hold; and there should be a basic objective, such as moving something and then fixing something with the wrench.

- **One colour, one meaning.** Yellow holds hands and lines. Orange, and the tubes of a truss, hold hands only. Everything flat holds nothing, but feet can still push off it.
- **Fewer of both.** Truss A has three rails with gaps between them, instead of one long one and a dozen around the module. Most handles on boxes are gone. Tether points are striped plates: four on truss A, three on truss B, six on the big station.
- **Grapple gun: three charges and fewer places.** The hook holds on yellow and on small things, and bounces off the rest. Its magnet forgives half a metre. Green boxes reload it.
- **The job explains the shoves.** The part that ends them is 14 m away, weighs 40 kg and takes one hand, so the other hand has to do all the holding.
- **The frame helps.** It takes the unit out of your hand within 0.9 m, whichever way it is turned. Lining it up by hand was not the fun part.
- **Tested by a player made of code** that uses only a person's inputs. It needs about 45 seconds, and it knows exactly where to go.

## Fifth playtest: the camera, and both hands free

The user said: the mouse sometimes moves the camera and sometimes does not, which feels clunky; and holding things is no fun, because it takes a hand. What you carry should be clipped to you.

- **The horizon stays level.** Before, looking around in one small circle tipped the view by about 45 degrees, and from then on the mouse turned the wrong way. Now sideways always turns around "up" (away from the Earth, or from what your boots stand on). Q and E lean the view, and it levels itself again. The helmet view still tumbles with the head.
- **The mouse always counts.** Quick flicks were thrown away as errors, and after Esc the browser could refuse to hand over the mouse, so that it stopped at the edge of the window.
- **The camera never jumps.** It moves in and out smoothly, sees past small boxes, and stops at 76 degrees up or down.
- **Small things go on your back.** Grab one and it is clipped under the jet pack, with its real weight: you start and stop more slowly, and your legs and jets push through the middle of you both. C lets go, W and C throws. One thing at a time; a second one stays in the hand.
- **It touches nothing on your back.** Catching on every tube would be real, and no fun.
- **The wrench goes on to the next loose bolt** on the job while you hold the button, and your body stays braced while it works.

## Sixth playtest: climbing like on a playground

The user said: the camera is good and the weight on the back is fine, but moving is still clunky. It should be fun, not too easy, a little goofy. Sometimes it is hard to climb somewhere that looks easy to reach with legs, knees and hands.

- **Measured first.** `tests/routes.ts` holds 21 routes over, under, around and up the trusses, climbed only by holding W and swapping hands.
- **Legs climb too** (`src/sim/climb.ts`). While you hold on or reach, the feet look for something to stand on. They hook bars and small boxes, push off flat walls, and carry you past a stretched arm. Every push acts on both sides.
- **What looks like a bar is one.** Thin braces used to be too smooth, although they looked the same as the tubes beside them. Lines and hooks still hold only on yellow.
- **Hands take the hold that gets you furthest,** not the first one they meet. When nothing holds you, they take any hold in reach.
- **Changing hands forgives.** A hand holds on for up to 0.7 seconds while the other one is on its way (0.12 when the knees have you). Open both, and you are off at once: that risk stays.
- **W follows the surface.** Looking at a wall, W climbs up it. With a box in the way, you rise over it.
