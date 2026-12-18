// Marca Open Finance Brasil (símbolo + logotipo), cores oficiais #147d96 e #3c3c3c.
export function OpenFinanceLogo({ height = 24 }: { height?: number }) {
  return (
    <span role="img" aria-label="Open Finance" style={{ display: "inline-flex", alignItems: "center", gap: height * 0.18, color: "#3c3c3c", lineHeight: 1, whiteSpace: "nowrap" }}>
      <svg width={height} height={height} viewBox="0 0 48 48" aria-hidden style={{ display: "block", flex: "none" }}>
        <path fill="#3c3c3c" d="M24.00 4.00 A20 20 0 1 1 9.86 38.14 L16.22 31.78 A11 11 0 1 0 24.00 13.00 Z" />
        <path fill="#147d96" d="M9.37 10.36 A20 20 0 0 1 24.00 4.00 L24.00 13.00 A11 11 0 0 0 15.96 16.50 Z" />
        <path fill="#147d96" d="M4.05 22.60 A20 20 0 0 1 7.42 12.82 L14.88 17.85 A11 11 0 0 0 13.03 23.23 Z" />
        <path fill="#147d96" d="M7.42 35.18 A20 20 0 0 1 4.05 25.40 L13.03 24.77 A11 11 0 0 0 14.88 30.15 Z" />
      </svg>
      <span style={{ fontSize: height * 0.92, letterSpacing: "-0.03em" }}>
        <strong style={{ fontWeight: 800 }}>open</strong><span style={{ fontWeight: 300 }}>finance</span>
      </span>
    </span>
  );
}
