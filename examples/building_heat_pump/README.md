# Water-to-water heat pump supplying a building

Run from the repository root (requires IPOPT):

```sh
.venv/bin/python examples/building_heat_pump/run.py
.venv/bin/python examples/building_heat_pump/run.py --fidelity floors
```

Each command writes a corresponding `lumped_workspace.json` or
`floors_workspace.json` for **Open workspace** in the model viewer.
`--nfe 96` halves the default 450-second backward-Euler time step.

The existing `heat_pump.aggregate` block supplies both variants, with existing
`water_property_package` models on both external sides. Each zone reuses the
existing `thermal_conditioner.energy_balance` as its water-side cooler/emitter.
The new `building_thermal_zone.rc` adds effective thermal capacity, outdoor heat
loss and a mean-water-temperature emitter law. The new
`building_heat_pump_system` owns the loop connections and return mixing.
No existing heat-pump or cooler equations are changed.

## Two building fidelities

- `lumped`: one internal temperature, one emitter and one effective thermal mass.
- `floors`: three parallel emitters and three internal temperatures, with
  conservative heat exchange between adjacent floors and a mass-weighted return.

The hot-water path is heat pump → emitter(s) → mixed return → heat pump.
The source side is a separate once-through water boundary at 12°C, 1 kg/s and
2 bar absolute; its outlet is exported. The two water circuits never mix.
Heating-loop flow is prescribed at 0.6 kg/s (0.2 per floor), at 2 bar absolute.
Pressure drops and circulation-pump work are neglected, so no hydraulic flow
prediction or pump performance is implied.

The heat pump has fixed heating COP 4 and electrical input 1.5 kW: 6 kW enters
the building and 4.5 kW is extracted from the source water. This is an illustrative
operating assumption, not a temperature-dependent performance prediction.
All example values are assumptions, not a calibrated building.

For each zone:

```
C dT/dt = Q_emitter - H (T - T_outdoor) + Q_gains + Q_interfloor
Q_emitter = UA (T_supply - Q_emitter / (2 m_dot cp) - T)
Q_interfloor,i = sum_j K_ij (T_j - T_i)
```

The emitter law uses the mean of supply and return water temperature, with
constant water heat capacity 4180 J/kg/K. The existing cooler removes
`Q_emitter` from water; the same heat enters the building thermal mass.
Outdoor loss is positive out of the building. Adjacent-floor exchanges cancel
when summing the building energy balance. Internal/solar gains default to zero.
The emitter approximation is intended for modest water temperature drops;
it has no valve, thermostat, storage or hydraulic dynamics.

Both variants total 30 MJ/K effective capacity, 400 W/K outdoor loss coefficient
and 800 W/K emitter conductance. Floor losses are 100, 130 and 170 W/K;
capacity and emitter conductance are divided equally. Adjacent floors exchange
heat with conductance 100 W/K. Equal initial floor temperatures therefore need
not remain equal. Supply temperature is solved from emitter transfer and loop
energy balance; it is not an imposed temperature setpoint.

The six-hour run starts at 20°C inside and 5°C outdoors. Outside temperature
falls to 0°C after two hours. As power stays constant, room temperatures fall.
Temperature initial conditions are fixed only at the first time point. The step
uses the first grid point strictly after 7200 s, so it applies to the following
backward-Euler interval. Use a grid containing that boundary for exact timing
(the default 48 and refinement 96 do). The lumped case finishes near 19.129°C.
Saved workspaces include the actual time-series outdoor-temperature resources.

## Is a tank representation sensible?

Yes, as an **equivalent heat capacity**: a tank analogy gives
`C_equivalent = m_equivalent cp_equivalent`. It should not identify room
temperature with heating-water temperature. The building mass represents air,
furnishings and participating fabric; a physical buffer tank is a separate
water inventory and can be added using the existing tank model.

A single temperature is useful for aggregate energy, sizing and slow supervisory
control. Floors are useful when exposure, occupancy, schedules or flow allocation
differ. A floor is only an appropriate zone if its temperature is sufficiently
uniform; rooms with different controls may require separate zones. If fabric
and air respond on distinct time scales, add separate air/fabric capacities
rather than only multiplying an air capacitance. EnergyPlus similarly formulates
zone energy balances with storage, gains, losses and interzone exchange; see its
[engineering reference](https://energyplus.readthedocs.io/en/stable/guides/engineering-reference/2.1-basis-for-the-zone-and-air-system-integration.html).

Avoid prescribing both a total heating demand and an internal temperature
trajectory independently. Here heat loss depends on indoor/outdoor temperature;
any demand reported at a target temperature is a derived quantity. An alternative
prescribed-demand cooler is useful for load-following tests, but cannot by itself
predict comfort. Likewise, avoid adding a measured total heat-demand series on
top of envelope losses if the series already includes those losses.

Tests check water-side duties, whole-building energy conservation, cancellation
of floor exchange, initial-only fixity, distinct floor temperatures, no-step
equilibrium and convergence toward the analytic lumped response.

## Virtual BACnet/IP device

Install the optional BACnet dependency in the project environment and start
the simulator from the repository root. The simulator also requires IPOPT.

```sh
uv pip install --python .venv/bin/python bacpypes3==0.0.110
.venv/bin/python -m examples.building_heat_pump.bacnet_simulator
```

The default binding is `127.0.0.1/8:47808`, with device instance `310001`.
For a controller on the same BACnet/IP subnet, pass the simulator host's
interface address and prefix with `--address`. Use `--instance` to assign a
unique instance on that network.

| Object | Point | Units | Access |
| --- | --- | --- | --- |
| Analog Value 1 | Heat Pump Heating Duty | kW | Commandable |
| Analog Input 1 | Indoor Temperature | °C | Read only |
| Analog Input 2 | Outdoor Temperature | °C | Read only |
| Analog Input 3 | Supply Water Temperature | °C | Read only |
| Analog Input 4 | Return Water Temperature | °C | Read only |

Write the desired delivered heating duty to `present-value` at a BACnet
priority such as 8. Valid commands range from 0 to 12 kW. Write BACnet
`null` at the same priority to release that slot. The highest active priority
wins, with a 6 kW relinquish default. For a local client on a different UDP
port, read and write directly to `127.0.0.1:47808`.

The server advances the existing lumped model every five seconds by default
(`--step-seconds`). It carries the indoor temperature forward, with constant
5°C outdoor air and an initial indoor temperature of 20°C. The 6 kW default
balances the initial building heat loss. Increasing duty changes the water
temperatures on the next update and warms the building gradually. Zero duty
lets the building cool with water circulation still assumed. The external
controller owns the room temperature loop. These parameters are illustrative,
and the algebraic water temperatures omit buffer and pipe transit delays.
