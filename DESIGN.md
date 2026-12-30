# Design

A physics sandbox for a future multiplayer game: coworkers on a spacewalk, repairing a station and mostly making things worse. It rests on physics, silliness and epic views of space.

**Question for this prototype:** is it fun to move around and mess with things in zero-g?

**Core rule:** everything you do pushes you back. Every force goes to both bodies, equal and opposite. The station too: it is a loose body of 60 tonnes, not a fixed one.

**Not now:** multiplayer, levels, objectives, scoring, air supply, final art.

## Steps

1. Movement: hands, kick, rotation, two trusses, loose things. **Built, waiting for a playtest**
2. Lines: tether, rail strap, limp coworker. **Built, waiting for a playtest**
3. First visual pass: sun, shadows, stars, Earth, lamp. **Built, waiting for a playtest**
4. Gadgets: jet pack, grav boots, wrench and bolt
5. Machines: mini ship, mechanical arm, exo loader, one at a time

Later ideas: meteorites, suit punctures that act as thrusters, voice along tethers, debris storms, day and night.

## Choices made while building

Change any of these if they do not feel good.

- **Only two things break the core rule.** Turning yourself in open space, which is weak, and the station slowly returning to its place. The second has a switch in the sliders.
- **Heavy or light.** Things under 60 kg are carried in the hand and follow your view. Heavier ones you hang on to, and W A S D moves you instead.
- **The kick goes where you look,** up to 80 degrees from straight off the surface. Facing the surface, you go straight back. For a third of a second you slip past what you kicked. Before that, almost every jump tripped over the truss.
- **Catching** has three outcomes. Below 2.5 m/s it is clean. Up to 5.5 m/s it holds, but the arm goes limp for a moment and you swing. Above that the hand is torn off, you spin, and the hand is numb for 0.7 s. A full kick is 6.5 m/s, so the longest jump is also the one you cannot catch.
- **The view** stays steady while you turn slowly, and is dragged along when you spin fast.
- **The tether bends around things** and presses on them, so you can swing around a truss or wind yourself up. It is thrown up to 7 m.
- **Hull and solar panels are smooth.** You can kick off them but not grip them, so rails matter.
