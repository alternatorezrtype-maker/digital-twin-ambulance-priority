# Digital Twin-Based V2V, V2I and V2X Traffic Management with Predictive Ambulance Priority

Code and data for the paper of the same title by Aditya Rahul Rajagopal, Ramcharan S, Angelo Wilson, Rishab Chowdary and Dhruv B K (RV College of Engineering, Bengaluru).

## Contents

| File | What it is |
|---|---|
| `index.html` | The interactive 3D digital twin. Open it in a web browser (needs internet access to load three.js). |
| `headless.js` | Runs the simulator's own code in Node.js without graphics, with a seeded random generator. The same seed and the same actions give an identical twin, which is how runs are cloned for the paired experiments. Adds one switch that turns junction reservation off (experiment E3). |
| `experiments.js` | Runs experiments E1, E2 and E3 from the paper and writes CSV files to `results/`. |
| `results/` | Raw results used in the paper. |

## Reproducing the results

Requires Node.js 18 or later.

```
node experiments.js        # all experiments
node experiments.js e1     # E1: paired ambulance trips (about 6 minutes)
node experiments.js e2     # E2: network performance (about 5 minutes)
node experiments.js e3     # E3: junction reservation ablation (about 5 minutes)
```

Seeds are fixed in `experiments.js`, so the CSV files are reproduced exactly.

## Results files

- `e1_ambulance_trips.csv`: 40 trials per traffic level, each run under three communication settings (`all_off`, `no_v2x`, `all_on`) on identical traffic.
- `e2_network.csv`: four communication and signal configurations, five 600 s runs per traffic level, no ambulances.
- `e3_reservation.csv`: junction reservation on and off, with and without communication, three 900 s runs per condition, with an overlap check every 0.08 s.
