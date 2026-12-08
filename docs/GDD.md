# Cubehead — Last Stand: Game Design & Balance Document (GDD)

**Role Focus:** Game Product / Economy & Systems Design  
**Genre:** 2D Top-Down Arena Survival Shooter (Hybrid-Casual Prototype)  
**Modes:** Tournament (Sectors 01–05) & Endless Survival  

---

## 1. Core Loop & Meta Loop

```mermaid
flowchart LR
    A["Combat Arena (Move / Aim / Dash)"] -->|"Eliminate Hostiles"| B["Earn Credits (¢) & XP"]
    B -->|"XP >= Threshold"| C["Level Up (+15 Max HP, +15 Max Stamina)"]
    B -->|"Sector Cleared"| D["Locker Room Shop"]
    D -->|"Unlock Weapons / Upgrade Tiers"| A
    A -->|"Clear Sector 05"| E["Tournament Victory + Run Telemetry"]
```

- **Micro Loop (0–30s):** Kite enemies around a sealed arena using WASD + Dash (`35` stamina, `0.38s` i-frames, `20/s` regen), aim with cursor, and switch unlocked weapons (`1`–`4` / `Q` / Scroll).
- **Macro Loop (1–4 min):** Clear Sectors `01` through `05` (or push Endless waves), reinvest earned credits (`¢`) into weapons or scaling stat tiers between sectors, and review post-run telemetry (Accuracy, Effective DPS, Economy Earn/Spend).

---

## 2. Weapon Progression & DPS Balance

All `HARDER HITS` (`damage`) and `QUICK HANDS` (`rateMul`) upgrades apply globally across every weapon, including melee (`BARE HANDS`).

| Slot | Weapon | Unlock Cost | Fire Rate (ms) | Shots / sec | Damage / Hit | Pellets | Max Base DPS | Role |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `[1]` | **BARE HANDS** | `0¢` | `500` | `2.00` | `1.00` | `1` | `2.00` | Early melee / emergency backup |
| `[2]` | **SERVICE PISTOL** | `40¢` | `330` | `3.03` | `1.00` | `1` | `3.03` | Reliable single-target kiting |
| `[3]` | **SCATTERGUN** | `85¢` | `620` | `1.61` | `0.65` | `5` | `5.24` | Crowd burst (up to `3.25` dmg/shot) |
| `[4]` | **PULSE RIFLE** | `115¢` | `145` | `6.90` | `0.85` | `1` | `5.86` | High-velocity sustained DPS |

**Design Intent:**
- **Service Pistol (`40¢`)** is intentionally affordable right after Sector 01 (`68¢` expected income), giving immediate range progression.
- **Scattergun (`85¢`)** rewards close-range risk with high burst (`3.25` max dmg/shot) at slower fire rate.
- **Pulse Rifle (`115¢`)** has the highest sustained DPS (`5.86`), rewarding players who save across 2 sectors.

---

## 3. Tournament Sectors (01–05) & Economy Curve

Enemy stats scale with sector index $w \in \{1..5\}$:
- **Infected:** $\text{HP} = 1 + \lfloor w / 6 \rfloor = 1$, Kill Reward = `8¢`, XP = `15`, Contact DPS = `9/s`
- **Brute:** $\text{HP} = 3 + \lfloor w / 4 \rfloor$ (`3` in S1–S3, `4` in S4–S5), Kill Reward = `16¢`, XP = `35`, Contact DPS = `17/s`
- **Sector Clear Bonus:** `20 + 5 * w` (`¢`)

| Sector | Name | Hostiles | Brute % | Spawn Delay | Expected Brutes | Expected Kill Credits | Clear Bonus | Total Expected Income | Cumulative Income |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **01** | PERIMETER BREACH | `6` | `0%` | `0.95s` | `0.0` | `48¢` | `25¢` | `73¢` | `73¢` |
| **02** | CARGO BAY | `8` | `15%` | `0.85s` | `1.2` | `74¢` | `30¢` | `104¢` | `177¢` |
| **03** | REACTOR CORE | `10` | `25%` | `0.75s` | `2.5` | `100¢` | `35¢` | `135¢` | `312¢` |
| **04** | BIO LAB | `12` | `35%` | `0.65s` | `4.2` | `130¢` | `40¢` | `170¢` | `482¢` |
| **05** | COMMAND DECK | `14` | `45%` | `0.55s` | `6.3` | `162¢` | *(Victory)* | `162¢` | `644¢` |

---

## 4. Shop Scaling & Level-Up Curve

### Incremental Shop Formulas
Each repeatable upgrade tracks tier $t \ge 0$:
$$\text{Cost}(t) = \text{round}\left(\text{BaseCost} \times 1.45^t\right)$$

| Upgrade | Base Cost | Lv 1 Effect | Scaling / Tier | Lv 2 Cost | Lv 3 Cost |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **HARDER HITS** | `55¢` | `+35%` DMG | `+10%` / tier | `80¢` | `116¢` |
| **FIELD DRESSING** | `35¢` | `+35` HP | `+10` HP / tier | `51¢` | `74¢` |
| **LIGHT FOOTED** | `45¢` | `+12%` Speed | `+4%` / tier | `65¢` | `95¢` |
| **QUICK HANDS** | `60¢` | `+22%` Rate | `+5%` / tier (cap `45%`) | `87¢` | `126¢` |
| **EXTRA PLATING** | `75¢` | `+25` Max HP | `+10` HP / tier | `109¢` | `158¢` |

### Level-Up Progression
- **XP Threshold:** $\text{XP}_{\text{next}}(L) = \text{round}(60 \times 1.35^{L-1})$ (`60`, `81`, `109`, `147`, `199`…)
- **Reward per Level:** `+15 Max HP` (heals `+15`) and `+15 Max Stamina` (restores `+20`).
- **Expected Level in Tournament:** ~`95` XP in S1 (Lv 2), ~`144` XP in S2 (Lv 3), ~`200` XP in S3 (Lv 4), ~`264` XP in S4 (Lv 5) — giving steady mid-combat survivability spikes.

---

## 5. Hybrid-Casual Mobile Teardown & Iteration Roadmap

Comparing this web prototype against mobile hybrid-casual benchmarks (*Survivor.io*, *Brotato Mobile*):
1. **Input Friction:** Desktop WASD + mouse aim must become **single-thumb virtual joystick + auto-aim** (or twin-stick) for mobile one-handed playability.
2. **Meta-Progression & Retention (D1/D7):** Current economy resets every run. Next iteration should introduce a persistent soft currency (e.g. *Scrap*) for permanent talent trees between runs.
3. **Monetization & LiveOps Hooks:**
   - **Rewarded Video (RV):** 1x Revive per run on defeat, or `2x` Credits after Sector 03.
   - **Telemetry KPIs to Track:** Sector 01–05 Clear Rate, Weapon Pick Rate (`Sidearm` vs `Scattergun` vs `Pulse Rifle`), Average Effective DPS, and Shop Upgrade Distribution.

