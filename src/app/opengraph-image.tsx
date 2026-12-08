import { OG_COLORS, OG_SIZE, ogImageResponse } from "./og-art";

export const alt = "Rouen/Sorties : que faire à Rouen ? Concerts, spectacles, expositions et sorties, mis à jour chaque jour.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function OpengraphImage() {
  const { bg, ink, ink3, line, accent } = OG_COLORS;
  return ogImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: bg,
        color: ink,
        fontFamily: "Archivo",
        borderBottom: `16px solid ${accent}`,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 156, fontWeight: 900, lineHeight: 0.9, textTransform: "uppercase" }}>
          <span>Rouen</span>
          <span style={{ color: accent }}>/</span>
          <span>Sorties</span>
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 28,
            fontSize: 80,
            fontWeight: 900,
            lineHeight: 0.95,
            textTransform: "uppercase",
          }}
        >
          Que faire à Rouen{" "}?
        </div>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 28,
          borderTop: `2px solid ${line}`,
          fontSize: 32,
          fontWeight: 600,
          color: ink3,
        }}
      >
        <span>Concerts, spectacles, expositions, sport</span>
        <span style={{ color: accent }}>Mis à jour chaque jour</span>
      </div>
    </div>,
  );
}
