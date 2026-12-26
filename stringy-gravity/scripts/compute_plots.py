"""
Compute exact numerical trajectories and phase portraits for the
O(D,D)-complete cosmology presentation, matching Figs. 1 and 2 of
Arapoglu, Cagan & Catal-Ozer.
"""
from pathlib import Path
import json
import math
import numpy as np
from scipy.integrate import solve_ivp, quad
from scipy.optimize import brentq

SQRT3 = math.sqrt(3.0)
X_MINUS = (3.0 - SQRT3) / 2.0
X_PLUS = (3.0 + SQRT3) / 2.0

# Reference GR densities at N = 0 (Sect. 7.1)
OR0 = 1e-4
OM0 = 0.3
OL0 = 0.6999


def gr_fractions(N_eff):
    """Exact GR ordinary fractions at e-fold N_eff (relative to N=0)."""
    # Use shifted log-sum-exp for numerical safety
    lr = math.log(OR0) - 4.0 * N_eff
    lm = math.log(OM0) - 3.0 * N_eff
    ll = math.log(OL0)
    m = max(lr, lm, ll)
    er, em, el = math.exp(lr - m), math.exp(lm - m), math.exp(ll - m)
    tot = er + em + el
    return er / tot, em / tot, el / tot


def base_rhs(t, y):
    x, oh = y
    dx = (6.0 - 4.0 * x) * oh - 2.0 * x + 4.0 * x**2 - (4.0 / 3.0) * x**3
    doh = oh * (-4.0 + 4.0 * x - (8.0 / 3.0) * x**2 - 8.0 * oh)
    return [dx, doh]


def lambda_plane_rhs(t, y):
    x, ol = y
    Hcal = ol - 1.0 - 2.0 * x + (4.0 / 3.0) * x**2
    dx = -3.0 * x + 2.0 * x**2 - x * Hcal
    dol = (-2.0 * x - 2.0 * Hcal) * ol
    return [dx, dol]


def trace_streamline(rhs, y0, xlim, ylim, t_max=15.0, n_pts=140, stop_pts=None):
    """Integrate forward and backward from y0 inside box [xlim, ylim]."""
    if stop_pts is None:
        stop_pts = []

    def out_of_bounds(t, y):
        margin = 0.08
        if y[0] < xlim[0] - margin or y[0] > xlim[1] + margin:
            return 0.0
        if y[1] < ylim[0] - margin or y[1] > ylim[1] + margin:
            return 0.0
        for px, py in stop_pts:
            if math.hypot(y[0] - px, y[1] - py) < 0.035:
                return 0.0
        return 1.0

    out_of_bounds.terminal = True

    def integrate_dir(sign):
        def f(t, y):
            v = rhs(t, y)
            norm = math.hypot(v[0], v[1])
            if norm < 1e-8:
                return [0.0, 0.0]
            # Normalize speed in phase space for uniform arc-length stepping!
            return [sign * v[0] / norm, sign * v[1] / norm]

        sol = solve_ivp(
            f, [0.0, t_max], y0,
            max_step=0.05, rtol=1e-7, atol=1e-9,
            events=out_of_bounds
        )
        return sol.y.T

    fwd = integrate_dir(+1.0)
    bwd = integrate_dir(-1.0)
    pts = np.vstack([bwd[::-1], fwd[1:]])

    # Clip strictly to box
    clipped = []
    for p in pts:
        if xlim[0] <= p[0] <= xlim[1] and ylim[0] <= p[1] <= ylim[1]:
            clipped.append([round(float(p[0]), 4), round(float(p[1]), 4)])
        elif len(clipped) > 0:
            # Keep only the connected component containing y0 if needed
            pass

    # Better: take contiguous segment around index len(bwd)-1
    idx0 = len(bwd) - 1
    lo = idx0
    while lo > 0 and xlim[0] <= pts[lo - 1, 0] <= xlim[1] and ylim[0] <= pts[lo - 1, 1] <= ylim[1]:
        lo -= 1
    hi = idx0
    while hi < len(pts) - 1 and xlim[0] <= pts[hi + 1, 0] <= xlim[1] and ylim[0] <= pts[hi + 1, 1] <= ylim[1]:
        hi += 1
    seg = pts[lo:hi + 1]
    if len(seg) < 4:
        return None
    # Downsample nicely
    if len(seg) > n_pts:
        idxs = np.linspace(0, len(seg) - 1, n_pts).astype(int)
        seg = seg[idxs]
    return [[round(float(p[0]), 4), round(float(p[1]), 4)] for p in seg]


def compute_fig1a():
    """Base system (x, Omega_h) phase portrait, matching Fig. 1(a)."""
    xlim = (-1.0, 3.6)
    ylim = (-0.55, 1.6)
    equilibria = [
        (0.0, 0.0),
        (X_MINUS, 0.0),
        (X_PLUS, 0.0),
        (1.0, -1.0 / 3.0),
    ]

    # Carefully chosen seed points so the portrait is clean, balanced, and reveals all basins
    seeds_phys = [
        # Open left basin (into B1)
        (-0.85, 0.35), (-0.75, 0.95), (-0.55, 1.45), (-0.25, 1.45),
        (-0.85, 0.08), (-0.4, 0.45), (0.15, 0.4), (0.35, 0.25),
        # Closed middle region (above Omega_k = 0 parabola)
        (0.2, 1.35), (0.65, 1.4), (1.1, 1.4), (1.55, 1.4),
        (2.0, 1.4), (2.45, 1.4), (2.85, 1.4),
        (0.85, 0.65), (1.25, 0.55), (1.65, 0.6), (2.05, 0.55),
        (0.75, 0.16), (1.15, 0.16), (1.55, 0.16), (1.95, 0.16),
        # Open right basin (into B3)
        (2.75, 0.18), (3.15, 0.35), (3.35, 0.95), (3.15, 1.45),
        (3.45, 0.08), (2.95, 0.65),
        # Along Omega_h = 0 axis
        (-0.6, 0.0), (0.3, 0.0), (1.5, 0.0), (3.1, 0.0),
    ]
    seeds_unphys = [
        (0.55, -0.25), (1.45, -0.25), (1.0, -0.12), (0.8, -0.45),
        (1.25, -0.45), (0.2, -0.35), (2.0, -0.35), (2.7, -0.3),
    ]

    lines_phys = []
    for s in seeds_phys:
        tr = trace_streamline(base_rhs, s, xlim, (0.0, ylim[1]), t_max=10.0, n_pts=90, stop_pts=equilibria)
        if tr:
            lines_phys.append(tr)

    lines_unphys = []
    for s in seeds_unphys:
        tr = trace_streamline(base_rhs, s, xlim, (ylim[0], 0.0), t_max=6.0, n_pts=60, stop_pts=equilibria)
        if tr:
            lines_unphys.append(tr)

    # Flat parabola Omega_h = 1 - 2x + 2/3 x^2
    xs = np.linspace(-0.4, 3.4, 120)
    flat_curve = []
    for xv in xs:
        yv = 1.0 - 2.0 * xv + (2.0 / 3.0) * xv**2
        if ylim[0] <= yv <= ylim[1]:
            flat_curve.append([round(float(xv), 4), round(float(yv), 4)])

    return {
        "xlim": list(xlim),
        "ylim": list(ylim),
        "lines_phys": lines_phys,
        "lines_unphys": lines_unphys,
        "flat_curve": flat_curve,
    }


def compute_fig1b():
    """w=-1, lambda=4 in flux-free plane Omega_h = 0, matching Fig. 1(b)."""
    xlim = (-1.0, 3.6)
    ylim = (0.0, 1.6)
    equilibria = [
        (0.0, 0.0),       # L1
        (X_MINUS, 0.0),   # L2
        (X_PLUS, 0.0),    # L3
        (1.0, 2.0 / 3.0), # L4
        (0.0, 1.0),       # L5
    ]

    seeds = [
        # Open left region flowing into L5
        (-0.85, 0.15), (-0.85, 0.55), (-0.85, 1.15), (-0.5, 1.45),
        (-0.25, 0.25), (-0.3, 0.75), (-0.15, 1.4),
        # Near L1 -> L5 axis
        (0.0, 0.35), (0.0, 1.35),
        # Between L2 and L5 / L4
        (0.35, 0.12), (0.55, 0.25), (0.45, 0.55), (0.25, 0.85),
        (0.65, 0.85), (0.5, 1.35), (0.85, 1.4), (1.15, 1.4),
        # Right of L4, closed region flowing to L3 or L5
        (1.45, 1.4), (1.85, 1.4), (2.25, 1.4), (2.65, 1.4),
        (1.5, 0.75), (1.9, 0.65), (1.45, 0.25), (1.9, 0.2),
        (0.95, 0.18), (1.25, 0.4),
        # Open right region flowing into L3
        (2.8, 0.15), (3.25, 0.35), (3.4, 0.95), (3.1, 1.4),
        (2.6, 0.75),
        # Along Omega_Lambda = 0 axis
        (-0.5, 0.0), (0.3, 0.0), (1.5, 0.0), (3.1, 0.0),
    ]

    lines = []
    for s in seeds:
        tr = trace_streamline(lambda_plane_rhs, s, xlim, ylim, t_max=10.0, n_pts=95, stop_pts=equilibria)
        if tr:
            lines.append(tr)

    xs = np.linspace(-0.4, 3.4, 120)
    flat_curve = []
    for xv in xs:
        yv = 1.0 - 2.0 * xv + (2.0 / 3.0) * xv**2
        if ylim[0] <= yv <= ylim[1]:
            flat_curve.append([round(float(xv), 4), round(float(yv), 4)])

    return {
        "xlim": list(xlim),
        "ylim": list(ylim),
        "lines": lines,
        "flat_curve": flat_curve,
    }


def compute_fig2ab():
    """Expanding flat solutions from N0 = -20 to N = 12 (Figs. 2a & 2b)."""
    N0 = -20.0
    N1 = 12.0

    def flat_ode(N, y):
        x, oh, phi = y
        B = max(0.0, 1.0 - 2.0 * x + (2.0 / 3.0) * x**2 - oh)
        fr, fm, fl = gr_fractions(N - phi)
        om, o_r, ol = B * fm, B * fr, B * fl
        Hcal = 4.0 * oh - 0.5 * om - o_r + ol - 1.0 - 2.0 * x + (4.0 / 3.0) * x**2
        dx = 6.0 * oh - 3.0 * x + 2.0 * x**2 - x * Hcal
        doh = -2.0 * (3.0 + Hcal) * oh
        dphi = x
        return [dx, doh, dphi]

    cases = [
        {"id": "upper_3", "label": "x₀ = 3", "x0": 3.0, "oh0": 0.0},
        {"id": "lower_05", "label": "x₀ = 0.5", "x0": 0.5, "oh0": 0.0},
        {"id": "lower_m15", "label": "x₀ = −1.5", "x0": -1.5, "oh0": 0.0},
        {"id": "lower_flux", "label": "x₀ = 0, Ωₕ₀ = 0.9", "x0": 0.0, "oh0": 0.9},
    ]

    results = {}
    t_eval = np.linspace(N0, N1, 320)
    for c in cases:
        sol = solve_ivp(
            flat_ode, [N0, N1], [c["x0"], c["oh0"], 0.0],
            t_eval=t_eval, method="DOP853", rtol=1e-11, atol=1e-13
        )
        # Verify final point
        xf, ohf, phif = sol.y[0, -1], sol.y[1, -1], sol.y[2, -1]
        print(f"Fig 2ab case {c['id']}: final x={xf:.6f}, oh={ohf:.2e}, dphi12={phif:.4f}, gs_ratio={math.exp(phif):.3f}")
        results[c["id"]] = {
            "label": c["label"],
            "N": [round(float(v), 3) for v in sol.t],
            "x": [round(float(v), 5) for v in sol.y[0]],
            "absx": [float(f"{max(abs(v), 1e-15):.4e}") for v in sol.y[0]],
            "oh": [float(f"{max(abs(v), 1e-15):.4e}") for v in sol.y[1]],
            "dphi12": round(float(phif), 4),
        }
    return results


def compute_fig2c():
    """
    Matter domination on the lower sheet (Sect. 7.4, Fig. 2c).
    Uses exact Einstein-frame s evolution via Eqs. (34)-(37).
    """
    N0 = -20.0
    fr0, fm0, fl0 = gr_fractions(N0)
    print(f"At N0=-20: fr0={fr0:.6e}, fm0={fm0:.6e}, fl0={fl0:.6e}")
    print(f"Characteristic scale fm0^2/(4*fl0) = {fm0**2 / (4.0 * fl0):.4e}")

    oh0 = 0.3
    xe = (3.0 - math.sqrt(3.0 + 6.0 * oh0)) / 2.0

    # History 1: x0 = 0, oh0 = 0.3 -> S0 = 0.3, B0 = 0.7
    # History 2: near-edge d = e^{-60}, x0 = xe - d
    d = math.exp(-60.0)
    B0_edge = d * (2.0 - 4.0 * xe / 3.0 + 2.0 * d / 3.0)
    S0_edge = (xe**2) / 3.0 + oh0  # exact up to O(d)

    bound_edge = math.sqrt(B0_edge) * fm0 / (2.0 * math.sqrt(S0_edge * fl0))
    print(f"Near-edge analytical bound Eq. (38): {bound_edge:.7f} (paper: 0.0016522)")

    def solve_history(x0, S0, B0, name):
        c = math.sqrt(3.0 * S0)
        # Integrate du/ds = 1/sqrt(D(s))
        # Include the Einstein-frame maximum of Eq. (37) in the plotted grid.
        peak_s = brentq(lambda s: 3*fl0*math.exp(6*s) - fr0*math.exp(2*s) - 3*S0/B0, 0, 28)
        s_grid = np.unique(np.append(np.linspace(0.0, 28.0, 560), peak_s))

        def D_of_s(s):
            return S0 + B0 * (fr0 * math.exp(2.0 * s) + fm0 * math.exp(3.0 * s) + fl0 * math.exp(6.0 * s))

        def u_ode(s, y):
            return [1.0 / math.sqrt(D_of_s(s))]

        sol_u = solve_ivp(u_ode, [0.0, 28.0], [0.0], t_eval=s_grid, method="DOP853", rtol=1e-12, atol=1e-14)
        u_vals = sol_u.y[0]

        s_out, fm_out, om_sf_out, om_ef_out = [], [], [], []
        max_om_sf = 0.0
        max_om_ef = 0.0
        dphi_end = 0.0

        for s, u in zip(s_grid, u_vals):
            D = D_of_s(s)
            # Compute dphi/ds from Eq. (36) safely even for large 2*c*u!
            # e^{2 dphi} = cosh(2cu) + (x0/c) sinh(2cu)
            # = 0.5*e^{2cu}*(1 + x0/c) + 0.5*e^{-2cu}*(1 - x0/c)
            z = 2.0 * c * u
            a_pos = 1.0 + x0 / c
            a_neg = 1.0 - x0 / c
            if z > 40.0:
                two_dphi = z + math.log(0.5 * a_pos)
                # d(2 dphi)/du = 2c * (a_pos - a_neg e^{-2z}) / (a_pos + a_neg e^{-2z})
                tanh_ratio = 1.0
            else:
                e2z = math.exp(-2.0 * z)
                two_dphi = z + math.log(0.5 * (a_pos + a_neg * e2z))
                tanh_ratio = (a_pos - a_neg * e2z) / (a_pos + a_neg * e2z)

            dphi = 0.5 * two_dphi
            dphi_ds = c * tanh_ratio / math.sqrt(D)
            # x = (dphi/ds) / (1 + dphi/ds) => 1 - x = 1 / (1 + dphi/ds)
            one_minus_x = 1.0 / (1.0 + dphi_ds)
            om_ef = (B0 * fm0 * math.exp(3.0 * s)) / D
            om_sf = om_ef * (one_minus_x**2)
            fm_val = (fm0 * math.exp(3.0 * s)) / (fr0 * math.exp(2.0 * s) + fm0 * math.exp(3.0 * s) + fl0 * math.exp(6.0 * s))

            max_om_ef = max(max_om_ef, om_ef)
            max_om_sf = max(max_om_sf, om_sf)
            dphi_end = dphi

            if 6.0 <= s <= 28.0:
                s_out.append(round(float(s), 3))
                fm_out.append(float(f"{fm_val:.4e}"))
                om_sf_out.append(float(f"{max(om_sf, 1e-12):.4e}"))
                om_ef_out.append(float(f"{max(om_ef, 1e-12):.4e}"))

        print(f"History {name}: max_om_ef={max_om_ef:.6f}, max_om_sf={max_om_sf:.6f}, dphi_end={dphi_end:.4f}")
        return {
            "s": s_out,
            "fm": fm_out,
            "om_sf": om_sf_out,
            "om_ef": om_ef_out,
            "max_om_ef": round(max_om_ef, 6),
            "max_om_sf": round(max_om_sf, 6),
            "dphi_inf": round(dphi_end, 2),
        }

    h_zero = solve_history(0.0, 0.3, 0.7, "x0=0")
    h_edge = solve_history(xe, S0_edge, B0_edge, "near-edge")

    return {
        "x0_zero": h_zero,
        "near_edge": h_edge,
        "bound_edge": round(bound_edge, 7),
    }


def compute_fig2d():
    """
    Dilaton displacement Delta_phi_12 vs x0 for Omega_h0 in {0, 0.3, 0.6, 0.9},
    plus inset local slope d(Delta_phi_inf)/d(ln(1/d)) at zero flux (Fig. 2d).
    """
    N0 = -20.0
    N1 = 12.0
    fr0, fm0, fl0 = gr_fractions(N0)

    def flat_ode(N, y):
        x, oh, phi = y
        B = max(0.0, 1.0 - 2.0 * x + (2.0 / 3.0) * x**2 - oh)
        fr, fm, fl = gr_fractions(N - phi)
        om, o_r, ol = B * fm, B * fr, B * fl
        Hcal = 4.0 * oh - 0.5 * om - o_r + ol - 1.0 - 2.0 * x + (4.0 / 3.0) * x**2
        dx = 6.0 * oh - 3.0 * x + 2.0 * x**2 - x * Hcal
        doh = -2.0 * (3.0 + Hcal) * oh
        return [dx, doh, x]

    curves = {}
    for oh0 in [0.0, 0.3, 0.6, 0.9]:
        xe = (3.0 - math.sqrt(3.0 + 6.0 * oh0)) / 2.0
        # Dense grid near xe so the vertical rise is crisp
        xs1 = np.linspace(-4.0, xe - 0.12, 42)
        xs2 = xe - np.geomspace(0.11, 2e-5, 28)
        xs = np.concatenate([xs1, xs2])
        x_list, dp_list = [], []
        for x0 in xs:
            sol = solve_ivp(
                flat_ode, [N0, N1], [float(x0), oh0, 0.0],
                method="DOP853", rtol=1e-9, atol=1e-11
            )
            dp = float(sol.y[2, -1])
            if -1.2 <= dp <= 5.4:
                x_list.append(round(float(x0), 5))
                dp_list.append(round(dp, 4))
        curves[str(oh0)] = {"x0": x_list, "dphi": dp_list, "xe": round(xe, 5)}

    # Inset: exact zero-flux infinite-time displacement vs L = ln(1/d)
    # Using Eq. (39): dphi_inf = x0 * int_0^inf ds / sqrt(S0 + B0*(fr0 e^{2s} + fm0 e^{3s} + fl0 e^{6s}))
    def dphi_inf_zero_flux(L):
        d = math.exp(-L)
        x0 = X_MINUS - d
        S0 = (x0**2) / 3.0
        B0 = 2.0 * d / SQRT3 + (2.0 / 3.0) * d**2
        # Split integral smoothly using change of variables or quad up to s_max where integrand is negligible
        # At s = 40, B0 * fl0 * e^{6s} >> S0 even for L=90 (6*40 = 240 > 90 + 71 = 161)
        def integrand(s):
            # Avoid overflow in exp(6s)
            if 6.0 * s > 600.0:
                return 0.0
            val = S0 + B0 * (fr0 * math.exp(2.0 * s) + fm0 * math.exp(3.0 * s) + fl0 * math.exp(6.0 * s))
            return 1.0 / math.sqrt(val)

        # Estimate crossover s_cross ~ (L + 71)/6 + 15
        s_cut = max(25.0, (L + 72.0) / 6.0 + 12.0)
        res, _ = quad(integrand, 0.0, s_cut, epsabs=1e-12, epsrel=1e-11, limit=200)
        return x0 * res

    # Same sample points and centered difference as the manuscript, Sect. 7.4.
    width = 0.05
    def local_slope(L):
        return (dphi_inf_zero_flux(L + width) - dphi_inf_zero_flux(L - width)) / (2 * width)

    slope_L = np.linspace(4.0, 82.0, 100).tolist()
    slope_val = [round(local_slope(L), 6) for L in slope_L]
    for L in (50, 55):
        print(f"Inset slope at L={L}: {local_slope(L):.4f}")

    return {
        "curves": curves,
        "inset": {
            "L": slope_L,
            "slope": slope_val,
        },
    }


if __name__ == "__main__":
    print("Computing Fig. 1(a)...")
    f1a = compute_fig1a()
    print(f"  {len(f1a['lines_phys'])} physical streamlines, {len(f1a['lines_unphys'])} unphysical streamlines")

    print("Computing Fig. 1(b)...")
    f1b = compute_fig1b()
    print(f"  {len(f1b['lines'])} streamlines")

    print("Computing Fig. 2(a,b)...")
    f2ab = compute_fig2ab()

    print("Computing Fig. 2(c)...")
    f2c = compute_fig2c()

    print("Computing Fig. 2(d)...")
    f2d = compute_fig2d()

    out = {
        "fig1a": f1a,
        "fig1b": f1b,
        "fig2ab": f2ab,
        "fig2c": f2c,
        "fig2d": f2d,
    }
    out_path = Path(__file__).resolve().parents[1] / "data" / "plot_data.js"
    with open(out_path, "w") as f:
        f.write("window.PLOT_DATA = ")
        json.dump(out, f, separators=(",", ":"))
        f.write(";\n")
    print(f"Saved {out_path} ({len(json.dumps(out))/1024:.1f} KB)")
