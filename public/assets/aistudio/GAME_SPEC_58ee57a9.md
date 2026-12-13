# Game Design & Milestone Specification (Unity 6)

## Core Vision
A 3D space combat simulator in Unity 6 combining *The Expanse*'s Newtonian flight and G-force physics with *War Thunder*'s internal subsystem/crew damage modeling and X-ray kill/hit camera.

## Core Systems
1. **6-DOF Newtonian Flight & G-Forces:**
   - Main drive thrust + 6-axis RCS translation/rotation + toggleable Flight Assist (auto-damping).
   - Variable mass $m(t)$ as reaction mass burns; runtime recalculation of total mass, Center of Mass ($\text{CoM}$), and diagonal `Rigidbody.inertiaTensor` when modules are mounted or destroyed.
   - Local G-force vector at any module or crew seat at local offset $\vec{r}$ from $\text{CoM}$:
     $$\vec{a}_{\text{local}}(\vec{r}) = \frac{\vec{F}_{\text{thrust}}}{m(t)} + \vec{\alpha} \times \vec{r} + \vec{\omega} \times (\vec{\omega} \times \vec{r})$$
   - Crew seats track G-strain/G-LOC based on seat orientation; weapons suffer turret slew slowdown or autoloader G-cutoffs above rated G-limits.
2. **Ballistics & Weapons:**
   - Hypervelocity railguns and Point Defense Cannons (PDCs) use swept `Physics.Raycast` segments (`prevPos` to `currPos`)—upgradable to Burst-compiled C# Jobs—so high-speed rounds never tunnel through hulls.
   - Turrets solve quadratic/quartic intercept lead angles; missiles use Proportional Navigation with delta-v fuel limits.
3. **War Thunder-Style Internal Damage & X-Ray Cam:**
   - Ships use an outer armor collider shell + child internal collider volumes (Reactor, Main Drive, RCS, Ammo Magazines, CIC/Crew).
   - Penetrating hits spawn internal spalling rays and update a `ShipDamageGraph` (e.g., Reactor damage reduces power to turrets/life support; injured crew slow reload/traverse).
   - Critical hits trigger an X-ray damage cam swapping the outer hull `MeshRenderer` to a translucent URP Fresnel/wireframe material and highlighting pierced internal modules and trajectory lines.
4. **Ship Scales, Drydock & Multiplayer:**
   - Prebuilt archetypes + scratch Drydock Ship Builder spanning agile corvettes to heavy dreadnoughts.
   - Every `ScriptableObject` module adds mass, power/heat load, and **Combat Value**; 4-axis 3D authoritative multiplayer arenas (Netcode for GameObjects / FishNet) match players and AI bots by similar total Ship Value, paired with structured single-player training missions.

## Incremental Build Roadmap
- **Level 1 (ACTIVE):** Single greybox ship in `Level1_FlightSandbox.unity`, `ScriptableObject` hull/thruster stats, 6-DOF Newtonian flight, toggleable Flight Assist, propellant burn, `FloatingOrigin` 64-bit coordinate tracking, and real-time local G-force readout on a nose-mounted Pilot Seat.
- **Level 2:** Bare-bones Drydock Ship Builder (Hull, Reactor, Main Drive, RCS, Cockpit/CIC) with live mass, $\text{CoM}$, inertia tensor, power/heat, and Combat Value calculation + Test Flight spawn.
- **Level 3:** AI target drones, swept-raycast PDCs/railguns, lead-tracking turrets, armor penetration + spalling cones, `ShipDamageGraph` degradation, G-force crew/weapon penalties, and prototype X-ray damage cam.
- **Level 4:** Authoritative client-server multiplayer, 4-axis 3D orbital arenas, and Ship Value matchmaking + bot backfill.
- **Level 5:** Blender ship meshes, internal module art, URP stencil/Fresnel X-ray shaders, cockpit audio, and training campaign missions.
- **Level 6:** Combat Value balance pass, Burst Job raycast stress optimization, and HUD/HOTAS polish.