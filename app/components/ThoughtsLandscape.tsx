"use client";

import { useEffect, useRef } from "react";

interface ThoughtsLandscapeProps {
  /** "hero" is the full sunrise valley; "banner" is the shorter reader strip. */
  variant?: "hero" | "banner";
}

const PINES = [
  // mid ridge
  { x: 242, y: 604, s: 0.52 },
  { x: 262, y: 612, s: 0.38 },
  { x: 468, y: 594, s: 0.56 },
  { x: 490, y: 603, s: 0.4 },
  { x: 604, y: 556, s: 0.5 },
  { x: 626, y: 564, s: 0.36 },
  { x: 932, y: 593, s: 0.54 },
  { x: 954, y: 601, s: 0.38 },
  { x: 1166, y: 616, s: 0.58 },
  { x: 1188, y: 624, s: 0.4 },
  { x: 1362, y: 614, s: 0.46 },
  // near ridge
  { x: 106, y: 678, s: 0.74 },
  { x: 132, y: 690, s: 0.52 },
  { x: 352, y: 664, s: 0.8 },
  { x: 378, y: 674, s: 0.55 },
  { x: 544, y: 672, s: 0.66 },
  { x: 734, y: 678, s: 0.72 },
  { x: 760, y: 688, s: 0.5 },
  { x: 986, y: 670, s: 0.82 },
  { x: 1012, y: 680, s: 0.56 },
  { x: 1244, y: 674, s: 0.7 },
  { x: 1270, y: 684, s: 0.48 },
  { x: 1398, y: 684, s: 0.56 },
];

const GRASS = [
  { x: 28, y: 906, s: 1.12 },
  { x: 138, y: 908, s: 0.76 },
  { x: 256, y: 906, s: 1.24 },
  { x: 392, y: 908, s: 0.72 },
  { x: 512, y: 906, s: 1.04 },
  { x: 652, y: 908, s: 0.68 },
  { x: 776, y: 906, s: 1.18 },
  { x: 906, y: 908, s: 0.82 },
  { x: 1036, y: 906, s: 1.08 },
  { x: 1176, y: 908, s: 0.7 },
  { x: 1296, y: 906, s: 1.2 },
  { x: 1412, y: 908, s: 0.86 },
];

/**
 * Original layered sunrise valley inspired by soft flat-vector mountain art.
 * Layers shift subtly with the pointer; scroll depth comes from the --tscroll
 * variable set on the scroll container. Everything is CSS/SVG (no WebGL).
 */
export default function ThoughtsLandscape({
  variant = "hero",
}: ThoughtsLandscapeProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const settle = () => {
      frame = 0;
      currentX += (targetX - currentX) * 0.12;
      currentY += (targetY - currentY) * 0.12;
      if (Math.abs(targetX - currentX) < 0.002) currentX = targetX;
      if (Math.abs(targetY - currentY) < 0.002) currentY = targetY;
      root.style.setProperty("--mx", currentX.toFixed(4));
      root.style.setProperty("--my", currentY.toFixed(4));
      if (currentX !== targetX || currentY !== targetY) {
        frame = window.requestAnimationFrame(settle);
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(settle);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotion.matches || !finePointer.matches) return;
      targetX = (event.clientX / window.innerWidth - 0.5) * 2;
      targetY = (event.clientY / window.innerHeight - 0.5) * 2;
      schedule();
    };

    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
      schedule();
    };

    const resetForPreference = () => {
      if (!reducedMotion.matches && finePointer.matches) return;
      targetX = 0;
      targetY = 0;
      currentX = 0;
      currentY = 0;
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      root.style.setProperty("--mx", "0");
      root.style.setProperty("--my", "0");
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onPointerLeave);
    reducedMotion.addEventListener("change", resetForPreference);
    finePointer.addEventListener("change", resetForPreference);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("mouseleave", onPointerLeave);
      reducedMotion.removeEventListener("change", resetForPreference);
      finePointer.removeEventListener("change", resetForPreference);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={`thoughts-landscape${
        variant === "banner" ? " thoughts-landscape--banner" : ""
      }`}
    >
      <svg
        className="thoughts-svg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="tl-sun-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fffbe4" stopOpacity="0.95" />
            <stop offset="26%" stopColor="#f6efbf" stopOpacity="0.58" />
            <stop offset="60%" stopColor="#d7e6cb" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#cfe4d8" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="tl-sun-core" cx="50%" cy="45%" r="62%">
            <stop offset="0%" stopColor="#fffef5" />
            <stop offset="68%" stopColor="#fbf4ca" />
            <stop offset="100%" stopColor="#f2e5a2" />
          </radialGradient>
          <radialGradient id="tl-mist-puff" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f4f9f3" stopOpacity="0.86" />
            <stop offset="52%" stopColor="#e9f2ec" stopOpacity="0.46" />
            <stop offset="100%" stopColor="#e9f2ec" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="tl-front-hill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1a3c39" />
            <stop offset="100%" stopColor="#0f2422" />
          </linearGradient>
          <g id="tl-pine">
            <path d="M0 0 L6 12 L2.5 11 L8 22 L3.5 21 L10 34 L-10 34 L-3.5 21 L-8 22 L-2.5 11 L-6 12 Z" />
            <rect x="-1.2" y="34" width="2.4" height="5" />
          </g>
          <g id="tl-grass-clump">
            <path d="M0 0 C-3 -22 -12 -46 -25 -65 C-9 -48 -2 -28 3 0 Z" />
            <path d="M5 0 C7 -30 16 -52 31 -73 C20 -46 12 -24 10 0 Z" />
            <path d="M-4 0 C-8 -18 -12 -32 -21 -44 C-9 -32 -4 -16 0 0 Z" />
            <path d="M8 0 C12 -20 22 -34 35 -45 C24 -32 16 -18 13 0 Z" />
            <path d="M1 0 C0 -34 -1 -56 -2 -75 C3 -52 5 -30 6 0 Z" />
            <path d="M-7 0 C-12 -14 -18 -24 -28 -32 C-16 -24 -8 -12 -3 0 Z" />
          </g>
        </defs>

        {/* High clouds */}
        <g className="thoughts-layer thoughts-layer-clouds">
          <g className="thoughts-cloud-drift thoughts-cloud-drift--slow">
            <ellipse cx="168" cy="222" rx="150" ry="18" fill="#e1efe8" opacity="0.26" />
            <ellipse cx="318" cy="248" rx="96" ry="12" fill="#e1efe8" opacity="0.2" />
            <ellipse cx="1170" cy="208" rx="170" ry="20" fill="#e1efe8" opacity="0.24" />
            <ellipse cx="1338" cy="240" rx="110" ry="14" fill="#e1efe8" opacity="0.18" />
          </g>
          <g className="thoughts-cloud-drift">
            <ellipse cx="318" cy="336" rx="112" ry="10" fill="#e9f3ee" opacity="0.15" />
            <ellipse cx="1098" cy="322" rx="146" ry="12" fill="#e9f3ee" opacity="0.15" />
            <ellipse cx="1132" cy="282" rx="86" ry="8" fill="#f5f6e8" opacity="0.13" />
          </g>
        </g>

        {/* Sun */}
        <g className="thoughts-layer thoughts-layer-sun">
          <g className="thoughts-sun-pulse">
            <circle cx="730" cy="346" r="232" fill="url(#tl-sun-halo)" />
            <circle cx="730" cy="346" r="32" fill="url(#tl-sun-core)" />
          </g>
        </g>

        {/* Birds */}
        <g className="thoughts-layer thoughts-layer-birds">
          <g className="thoughts-bird-track thoughts-bird-track--a">
            <g transform="translate(548 242) scale(0.95)">
              <path d="M-11 0 Q-5 -7 0 0 Q5 -7 11 0" />
            </g>
            <g transform="translate(588 228) scale(0.68)">
              <path d="M-11 0 Q-5 -7 0 0 Q5 -7 11 0" />
            </g>
            <g transform="translate(512 268) scale(0.58)">
              <path d="M-11 0 Q-5 -7 0 0 Q5 -7 11 0" />
            </g>
          </g>
          <g className="thoughts-bird-track thoughts-bird-track--b">
            <g transform="translate(1062 182) scale(0.7)">
              <path d="M-11 0 Q-5 -7 0 0 Q5 -7 11 0" />
            </g>
            <g transform="translate(1104 196) scale(0.5)">
              <path d="M-11 0 Q-5 -7 0 0 Q5 -7 11 0" />
            </g>
          </g>
        </g>

        {/* Far ridges */}
        <g className="thoughts-layer thoughts-layer-r1">
          <path
            d="M0 505 L110 463 L200 486 L300 431 L398 470 L500 437 L610 477 L730 393 L820 437 L930 408 L1040 460 L1150 430 L1260 473 L1350 446 L1440 478 L1440 900 L0 900 Z"
            fill="#b7d6ca"
            opacity="0.78"
          />
        </g>
        <g className="thoughts-layer thoughts-layer-r2">
          <path
            d="M0 575 L95 532 L190 558 L300 512 L410 552 L520 505 L630 546 L740 493 L850 543 L960 512 L1070 558 L1180 523 L1290 565 L1380 540 L1440 562 L1440 900 L0 900 Z"
            fill="#8ebbb0"
            opacity="0.9"
          />
        </g>

        {/* Mist between far and mid ridges */}
        <g className="thoughts-layer thoughts-layer-mist1">
          <g className="thoughts-mist-drift">
            <ellipse cx="410" cy="572" rx="430" ry="34" fill="url(#tl-mist-puff)" />
            <ellipse cx="1040" cy="584" rx="470" ry="38" fill="url(#tl-mist-puff)" opacity="0.9" />
          </g>
        </g>

        {/* Mid ridge with pines and the little observatory */}
        <g className="thoughts-layer thoughts-layer-r3">
          <path
            d="M0 640 L110 592 L220 622 L335 558 L460 610 L585 568 L700 610 L820 555 L940 606 L1060 575 L1190 625 L1310 588 L1440 630 L1440 900 L0 900 Z"
            fill="#5f9993"
          />
          <g fill="#2c6061">
            {PINES.filter((pine) => pine.y < 640).map((pine) => (
              <use
                key={`m-${pine.x}`}
                href="#tl-pine"
                transform={`translate(${pine.x} ${pine.y}) scale(${pine.s})`}
              />
            ))}
          </g>
          {/* Small observatory silhouette with one warm window */}
          <g transform="translate(820 538)">
            <rect x="-21" y="20" width="42" height="22" rx="2" fill="#1f4a4c" />
            <path d="M-27 20 A27 24 0 0 1 27 20 Z" fill="#1f4a4c" />
            <rect x="-29" y="20" width="58" height="4" rx="1.6" fill="#17393c" />
            <rect x="-1.6" y="-23" width="3.2" height="21" fill="#1f4a4c" />
            <circle cx="0" cy="-24" r="3.4" fill="#ffe7a6" />
            <rect x="-5.5" y="27" width="11" height="12" rx="1.2" fill="#ffe7a6" opacity="0.5" />
            <rect x="-12" y="28" width="4" height="7" rx="1" fill="#ffe7a6" opacity="0.28" />
          </g>
        </g>

        {/* Near ridge with larger pines */}
        <g className="thoughts-layer thoughts-layer-r4">
          <path
            d="M0 708 L140 652 L270 690 L400 630 L530 684 L670 648 L800 696 L930 652 L1070 700 L1210 655 L1340 694 L1440 668 L1440 900 L0 900 Z"
            fill="#347073"
          />
          <g fill="#1d4a4c">
            {PINES.filter((pine) => pine.y >= 640).map((pine) => (
              <use
                key={`n-${pine.x}`}
                href="#tl-pine"
                transform={`translate(${pine.x} ${pine.y}) scale(${pine.s})`}
              />
            ))}
          </g>
        </g>

        {/* Mist in the valley */}
        <g className="thoughts-layer thoughts-layer-mist2">
          <g className="thoughts-mist-drift thoughts-mist-drift--slow">
            <ellipse cx="310" cy="724" rx="480" ry="42" fill="url(#tl-mist-puff)" opacity="0.8" />
            <ellipse cx="1040" cy="732" rx="540" ry="44" fill="url(#tl-mist-puff)" opacity="0.76" />
          </g>
        </g>

        {/* Foreground hills + grass */}
        <g className="thoughts-layer thoughts-layer-front">
          <path
            d="M0 768 C180 728 340 760 520 744 C700 726 860 760 1040 742 C1210 724 1340 752 1440 736 L1440 900 L0 900 Z"
            fill="#1d4a46"
          />
          <path
            d="M0 824 C240 786 470 826 720 802 C980 778 1210 818 1440 794 L1440 900 L0 900 Z"
            fill="url(#tl-front-hill)"
          />
          <path
            d="M0 824 C240 786 470 826 720 802 C980 778 1210 818 1440 794"
            fill="none"
            stroke="#5c978d"
            strokeWidth="2"
            opacity="0.28"
          />
          <g className="thoughts-grass">
            {GRASS.map((clump) => (
              <g
                key={clump.x}
                transform={`translate(${clump.x} ${clump.y}) scale(${clump.s})`}
              >
                <g className="thoughts-grass-sway">
                  <use href="#tl-grass-clump" />
                </g>
              </g>
            ))}
          </g>
        </g>

        {/* Light pollen flecks */}
        <g className="thoughts-layer thoughts-layer-pollen">
          <g className="thoughts-pollen-drift">
            <circle cx="410" cy="470" r="2.4" fill="#fff6d7" opacity="0.55" />
            <circle cx="556" cy="418" r="1.8" fill="#fff6d7" opacity="0.4" />
            <circle cx="912" cy="452" r="2.2" fill="#fff6d7" opacity="0.5" />
            <circle cx="1066" cy="402" r="1.6" fill="#fff6d7" opacity="0.42" />
            <circle cx="676" cy="502" r="1.7" fill="#fff6d7" opacity="0.36" />
            <circle cx="1214" cy="476" r="2" fill="#fff6d7" opacity="0.38" />
          </g>
        </g>
      </svg>
    </div>
  );
}
