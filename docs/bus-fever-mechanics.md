# How Bus Fever Party 1.4.0 works

Static analysis of `Bus-Fever-Party-1.4.0.xapk`. The app was never run.

**Engine:** Unity 2022.3.62, compiled with IL2CPP (arm64).
**Tools:** rea 7.2.0 (`inspect-il2cpp-metadata`) for class, method and field names; UnityPy for bundles, levels and configuration.

## What was and was not examined

- Read: names of about 16,000 types and 99,000 methods, the `BusJamConfig` tuning asset, the `gamescene` and conveyor prefabs, and all 200 assets in `level_escape_g`.
- Not read: level groups A, B, E and F, which have no readable bundle header and look encrypted. They were left alone.
- Not done: method bodies were not decompiled. Points marked *inferred* come from names, data and the store description, not from code.

## Rules

| Rule | Evidence |
| --- | --- |
| Vehicles seat 4, 6 or 10 and face a direction. Tapping one drives it straight out if nothing blocks it. | `vehicles[].seats`, `rotation`; `VehicleContext.CanVehicleDriveOut` |
| A blocked vehicle bumps and returns. *Inferred* | `ICollideVehicle.BeforeCollideForwardAsync` / `AfterCollideBackwardAsync` |
| 4 normal parking spots, 3 unlockable, 1 VIP. | `gamescene`: `PS_1`-`PS_4`, `PS_AD_1`-`PS_AD_3`, `PS_VIP` |
| Passengers ride a closed loop with a fixed number of slots, refilled from two queues. | `ConveyorBelt.capacity` = 39 (belt 1) and 32 (belt 2); `LeftQueuePath`, `RightQueuePath` |
| Boarding only happens in one stretch of the loop. | `exitStartPercent` 0.605, `exitEndPercent` 0.78 (belt 2) |
| Passenger order is authored per level, not random. | `fixedPassengerSequence` |
| A jam is judged after a 2.5 second delay. *Inferred: the losing check* | `carJamJudgeDelay` |

## Boosters

- **Arrange:** boards matching passengers from the loop and queues (`PropArrange`).
- **Jumble:** reassigns vehicle colours (`PropJumble`).
- **VIP:** an aircraft collects a chosen vehicle (`PropVip`, `PropVipAircraft`).

## Difficulty

Level 1 has 14 vehicles, 3 colours and 108 passengers. Level 2 already has 44 vehicles and 8 colours. Later sampled levels have 29 to 77 vehicles and up to 11 colours.

Special pieces: hidden-colour vehicles, turning vehicles, garages, elevators, gate queues, linked vehicles, wrenches, two-colour vehicles, step-limited ambulances and timed fire trucks.
