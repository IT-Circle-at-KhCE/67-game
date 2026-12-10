export function GestureDemo() {
  return (
    <svg className="gesture-demo" viewBox="0 0 200 190" role="img" aria-label="Animated figure moving hands up and down alternately, palms up">
      <g className="demo-label demo-label-six">
        <text x="34" y="44">6</text>
      </g>
      <g className="demo-label demo-label-seven">
        <text x="146" y="44">7</text>
      </g>
      <circle cx="100" cy="52" r="19" className="demo-body" />
      <path d="M72 84 Q100 76 128 84 L122 150 L78 150 Z" className="demo-body" />
      <path d="M72 86 L64 122" className="demo-limb" />
      <path d="M128 86 L136 122" className="demo-limb" />
      <g className="demo-forearm demo-forearm-left">
        <path d="M64 122 L34 118" className="demo-limb demo-six" />
        <path d="M22 112 Q32 122 44 114" className="demo-palm demo-six" />
      </g>
      <g className="demo-forearm demo-forearm-right">
        <path d="M136 122 L166 118" className="demo-limb demo-seven" />
        <path d="M156 114 Q168 122 178 112" className="demo-palm demo-seven" />
      </g>
      <path d="M86 150 L82 186 M114 150 L118 186" className="demo-limb" />
    </svg>
  );
}
