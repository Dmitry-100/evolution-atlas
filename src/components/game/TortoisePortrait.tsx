import { useId } from "react";

// Side view for devices without WebGL. The same four profile indices control
// proportions, shell shade, the opening above the neck and leg length.
export function TortoisePortrait({ profile }: { profile: readonly number[] }) {
  const id = useId();
  const [size, climate, diet, mobility] = profile;
  const height = mobility * 3;
  const lift = diet * 16;
  const top = 12 + diet * 8;
  const scale = 0.76 + size * 0.119;
  const shell = `M23 84 Q26 ${top + 2} 86 ${top} C128 ${top - 3} 140 ${top + 15} 164 ${80 - lift} Q128 96 23 84Z`;
  return (
    <svg
      viewBox="0 0 240 132"
      className="game-creature-portrait"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop
            stopColor={["#dfb678", "#b99862", "#939181"][Math.round(climate)]}
          />
          <stop
            offset="1"
            stopColor={["#765331", "#59422a", "#403e32"][Math.round(climate)]}
          />
        </linearGradient>
        <clipPath id={id + "-shell"}>
          <path d={shell} />
        </clipPath>
      </defs>
      <g
        transform={`translate(120 119) scale(${scale}) translate(-120 ${-116 - height})`}
      >
        <ellipse cx="101" cy={114 + height} rx="88" ry="6" fill="#080c0799" />
        <path d="M51 76L12 95L53 89L142 94L161 80Z" fill="#6d5c43" />
        {[61, 132, 44, 142].map((x, i) => (
          <g key={x} transform={`translate(${x} ${77 + height})`}>
            <path
              d={`M-6 ${-height} Q-15 13 -10 34 Q-7 39 15 35 Q16 21 9 ${-height}Z`}
              fill={i < 2 ? "#504734" : "#938369"}
              stroke="#433c2e"
              strokeWidth="2"
            />
            <path
              d="M-7 30l2 5m5 -6l2 6m5 -6l3 5"
              stroke="#cbaf7c"
              strokeWidth="3"
            />
          </g>
        ))}
        <path
          d={`M132 61 Q157 76 190 ${65 - lift} L200 ${83 - lift} Q152 103 136 81Z`}
          fill="#958060"
          stroke="#62492c"
          strokeWidth="2"
        />
        <g transform={`translate(194 ${73 - lift}) rotate(${-diet * 7})`}>
          <path
            d="M-11 -10Q1 -22 20 -10Q30 -3 23 6Q6 19 -11 9"
            fill="#b39b74"
            stroke="#624d35"
            strokeWidth="1.6"
          />
          <path
            d="M6 4Q13 6 25 1"
            fill="none"
            stroke="#473827"
            strokeWidth="1.7"
          />
          <circle
            cx="6"
            cy="-6"
            r="4.3"
            fill="#1c211b"
            stroke="#dbb875"
            strokeWidth="1.6"
          />
          <circle cx="7" cy="-7" r="1.3" fill="white" />
          <circle cx="21" cy="-5" r="1.4" fill="#443d2b" />
        </g>
        <path d={shell} fill={`url(#${id})`} stroke="#bca070" strokeWidth="2" />
        <g
          clipPath={`url(#${id}-shell)`}
          stroke="#4c3628"
          strokeWidth="2"
          fill="none"
        >
          {[0, 1, 2, 3].map((i) => (
            <g key={i} transform={`translate(${22 + i * 36} ${top + 8})`}>
              <path d="M0 -28L16 2L4 19L-2 70M16 2H30L40 19" />
              <path
                d="M10 25L18 9L26 9L34 23L30 36L12 36Z"
                stroke="#e4c287"
                opacity=".5"
              />
            </g>
          ))}
          <path
            d={`M20 76Q108 83 172 ${68 - lift}`}
            stroke="#d8b686"
            strokeWidth="4"
          />
        </g>
      </g>
    </svg>
  );
}
