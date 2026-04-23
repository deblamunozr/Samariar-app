import { useState, useRef } from "react";
import "./index.css";

const WEBHOOK_URL = import.meta.env.VITE_WEBHOOK_URL || "TU_WEBHOOK_DE_MAKE_AQUI";

export default function SamariarApp() {
  const [step, setStep] = useState("form");
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [sendingToSheets, setSendingToSheets] = useState(false);
  const [savedToSheets, setSavedToSheets] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [photoAnalysis, setPhotoAnalysis] = useState("");
  const [copiedKey, setCopiedKey] = useState(null);
  const fileInputRef = useRef();

  const [form, setForm] = useState({
    nombre: "", precio: "", ubicacion: "",
    habitaciones: "", banos: "", metros: "",
    tipo: "Casa residencial", vibe: "Lujosa y aspiracional", descripcion: "",
  });

  const tipoOptions = ["Casa residencial", "Apartamento/condo", "Terreno", "Propiedad comercial"];
  const vibeOptions = ["Lujosa y aspiracional", "Familiar y cálida", "Moderna y minimalista", "Inversión/negocio"];

  function handleChange(e) { setForm({ ...form, [e.target.name]: e.target.value }); }

  async function handlePhotoUpload(e) {
    const files = Array.from(e.target.files);
    if (photos.length + files.length > 8) { alert("Máximo 8 fotos"); return; }
    const newPhotos = await Promise.all(files.map(async (file) => {
      const base64 = await fileToBase64(file);
      const preview = URL.createObjectURL(file);
      return { file, preview, base64 };
    }));
    setPhotos(prev => [...prev, ...newPhotos]);
  }

  function removePhoto(index) { setPhotos(prev => prev.filter((_, i) => i !== index)); }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function analyzePhotos() {
    if (photos.length === 0) return "";
    setLoadingMsg("Analizando fotos con IA...");
    const imageContent = photos.slice(0, 5).map(p => ({
      type: "image",
      source: { type: "base64", media_type: p.file.type || "image/jpeg", data: p.base64 }
    }));
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": import.meta.env.VITE_ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: "claude-opus-4-5",
        max_tokens: 1000,
        messages: [{
          role: "user",
          content: [
            ...imageContent,
            { type: "text", text: `Eres un experto en bienes raíces de lujo. Analiza estas fotos de una propiedad y describe detalladamente: acabados, espacios, iluminación, diseño, materiales, amenidades visibles y puntos destacables. Lenguaje aspiracional y elegante. Máximo 200 palabras.` }
          ]
        }]
      })
    });
    const data = await response.json();
    return data.content?.find(b => b.type === "text")?.text || "";
  }

  async function generateCopy() {
    setLoading(true);
    setError(null);
    try {
      let analysis = "";
      if (photos.length > 0) {
        analysis = await analyzePhotos();
        setPhotoAnalysis(analysis);
      }
      setLoadingMsg("Generando copy para Instagram...");
      const prompt = `Eres el asistente de marketing de Samariar Real Estate, agencia inmobiliaria premium en Honduras.

Datos:
- Nombre: ${form.nombre}
- Tipo: ${form.tipo}
- Precio: $${form.precio}
- Ubicación: ${form.ubicacion}
- Habitaciones: ${form.habitaciones}
- Baños: ${form.banos}
- Metros²: ${form.metros}
- Vibe: ${form.vibe}
- Notas: ${form.descripcion}
${analysis ? `\nAnálisis visual:\n${analysis}` : ""}

JSON estricto sin markdown:
{
  "descripcion_ig": "descripción IG elegante max 150 palabras con emojis",
  "hashtags": "20 hashtags español+inglés separados por espacio, incluye #SamariarRealEstate",
  "cancion_sugerida": "nombre - artista (por qué encaja)",
  "cta": "llamada a la acción corta y poderosa",
  "highlights": ["punto clave 1", "punto clave 2", "punto clave 3"]
}`;

      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": import.meta.env.VITE_ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: "claude-opus-4-5",
          max_tokens: 1000,
          messages: [{ role: "user", content: prompt }]
        })
      });
      const data = await response.json();
      const text = data.content?.find(b => b.type === "text")?.text || "";
      const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());
      setResult(parsed);
      setStep("result");
    } catch (err) {
      setError("Error generando el copy. Verifica tu API key.");
    } finally {
      setLoading(false);
      setLoadingMsg("");
    }
  }

  async function saveToSheets() {
    setSendingToSheets(true);
    try {
      await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: new Date().toLocaleDateString("es-HN"),
          ...form,
          analisis_fotos: photoAnalysis,
          num_fotos: photos.length,
          copy_ig: result?.descripcion_ig,
          hashtags: result?.hashtags,
          cancion: result?.cancion_sugerida,
          cta: result?.cta,
          highlights: result?.highlights?.join(" | "),
          status: "Disponible",
        })
      });
      setSavedToSheets(true);
    } catch { alert("Error enviando a Google Sheets."); }
    finally { setSendingToSheets(false); }
  }

  function copyToClipboard(text, key) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  function reset() {
    setStep("form"); setResult(null); setError(null);
    setSavedToSheets(false); setPhotos([]); setPhotoAnalysis("");
    setForm({ nombre: "", precio: "", ubicacion: "", habitaciones: "", banos: "", metros: "", tipo: "Casa residencial", vibe: "Lujosa y aspiracional", descripcion: "" });
  }

  return (
    <div className="app-wrap">
      <div className="header">
        <div>
          <div className="logo-sub">Samariar</div>
          <div className="logo-name">Real Estate</div>
        </div>
        <div className="header-right">Property Manager</div>
      </div>

      <div className="main">
        {loading && (
          <div className="loading-state">
            <div className="spinner" />
            <p className="loading-title">{loadingMsg}</p>
            <p className="loading-sub">{photos.length > 0 ? "La IA examina acabados, espacios y detalles visuales..." : "Generando contenido premium para Instagram..."}</p>
          </div>
        )}

        {!loading && step === "form" && (
          <div className="fade-up">
            <div className="page-title">
              <h1>Nueva Propiedad</h1>
              <p>Sube las fotos · La IA las analiza y genera el copy automáticamente</p>
            </div>
            <div className="divider" />

            {/* FOTOS */}
            <div className="field">
              <label>Fotos de la propiedad {photos.length > 0 && <span className="muted">({photos.length}/8)</span>}</label>
              {photos.length === 0 ? (
                <div className="upload-zone" onClick={() => fileInputRef.current.click()}>
                  <div className="upload-icon">📸</div>
                  <p>Toca para subir fotos</p>
                  <span>La IA analiza acabados, espacios y características · Máximo 8</span>
                </div>
              ) : (
                <div className="photo-grid">
                  {photos.map((p, i) => (
                    <div key={i} className="photo-thumb">
                      <img src={p.preview} alt="" />
                      <button className="remove-btn" onClick={() => removePhoto(i)}>×</button>
                    </div>
                  ))}
                  {photos.length < 8 && (
                    <div className="add-more" onClick={() => fileInputRef.current.click()}>+</div>
                  )}
                </div>
              )}
              <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handlePhotoUpload} style={{ display: "none" }} />
            </div>

            <div className="divider" />

            <div className="grid2">
              <div className="field"><label>Tipo de propiedad</label>
                <select name="tipo" value={form.tipo} onChange={handleChange}>
                  {tipoOptions.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div className="field"><label>Vibe del post</label>
                <select name="vibe" value={form.vibe} onChange={handleChange}>
                  {vibeOptions.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
            </div>

            <div className="grid2">
              <div className="field"><label>Nombre / Referencia</label>
                <input name="nombre" value={form.nombre} onChange={handleChange} placeholder="Casa Lomas del Pedregal" />
              </div>
              <div className="field"><label>Precio (USD)</label>
                <input name="precio" value={form.precio} onChange={handleChange} placeholder="250,000" />
              </div>
            </div>

            <div className="field"><label>Ubicación</label>
              <input name="ubicacion" value={form.ubicacion} onChange={handleChange} placeholder="Tegucigalpa, Honduras" />
            </div>

            <div className="grid3">
              <div className="field"><label>Habitaciones</label><input name="habitaciones" value={form.habitaciones} onChange={handleChange} placeholder="3" /></div>
              <div className="field"><label>Baños</label><input name="banos" value={form.banos} onChange={handleChange} placeholder="2" /></div>
              <div className="field"><label>Metros²</label><input name="metros" value={form.metros} onChange={handleChange} placeholder="180" /></div>
            </div>

            <div className="field"><label>Notas <span className="muted">(opcional)</span></label>
              <textarea name="descripcion" value={form.descripcion} onChange={handleChange} placeholder="Lo que la IA no puede ver: precio negociable, financiamiento..." rows={3} />
            </div>

            {error && <p className="error-msg">{error}</p>}

            <button className="btn-primary" onClick={generateCopy} disabled={!form.nombre || !form.precio}>
              {photos.length > 0 ? `✦ Analizar ${photos.length} foto${photos.length > 1 ? "s" : ""} y Generar Copy` : "✦ Generar Copy con IA"}
            </button>
          </div>
        )}

        {!loading && step === "result" && result && (
          <div>
            <div className="fade-up result-header">
              <div className="result-nav">
                <button className="btn-secondary" onClick={reset}>← Nueva propiedad</button>
                {savedToSheets && <span className="badge-saved">✓ Guardado en Sheets</span>}
              </div>
              <h1>{form.nombre}</h1>
              <p className="result-meta">${form.precio} · {form.ubicacion}</p>
            </div>

            {photos.length > 0 && (
              <div className="fade-up photos-result">
                <div className="section-label">{photos.length} foto{photos.length > 1 ? "s" : ""} analizadas</div>
                <div className="photo-grid">
                  {photos.map((p, i) => <div key={i} className="photo-thumb"><img src={p.preview} alt="" /></div>)}
                </div>
                {photoAnalysis && (
                  <div className="analysis-box">
                    <div className="analysis-label">Análisis visual IA</div>
                    <p>{photoAnalysis}</p>
                  </div>
                )}
              </div>
            )}

            <div className="divider" />

            {result.highlights && (
              <div className="fade-up highlights">
                <div className="section-label">Puntos clave de venta</div>
                {result.highlights.map((h, i) => <span key={i} className="highlight-pill">✦ {h}</span>)}
              </div>
            )}

            {[
              { key: "ig", title: "Descripción Instagram", content: result.descripcion_ig },
              { key: "cta", title: "Call to Action", content: result.cta, italic: true },
              { key: "hash", title: "Hashtags", content: result.hashtags, small: true },
            ].map(({ key, title, content, italic, small }) => (
              <div key={key} className="result-card fade-up">
                <div className="result-card-header">
                  <h3>{title}</h3>
                  <button className={`copy-btn ${copiedKey === key ? "copied" : ""}`} onClick={() => copyToClipboard(content, key)}>
                    {copiedKey === key ? "✓ Copiado" : "Copiar"}
                  </button>
                </div>
                <p style={{ fontStyle: italic ? "italic" : "normal", fontSize: small ? "13px" : "15px", lineHeight: small ? 2 : 1.7, color: small ? "#c9a96ecc" : "#d4ccc4" }}>{content}</p>
              </div>
            ))}

            <div className="result-card fade-up song-card">
              <h3>🎵 Canción Sugerida</h3>
              <p>{result.cancion_sugerida}</p>
            </div>

            <div className="divider" />

            <div className="result-actions fade-up">
              <button className="btn-primary" onClick={saveToSheets} disabled={sendingToSheets || savedToSheets}>
                {sendingToSheets ? "Guardando..." : savedToSheets ? "✓ Guardado en Sheets" : "Guardar en Google Sheets"}
              </button>
              <button className="btn-secondary" onClick={reset}>Nueva Propiedad</button>
            </div>
            <p className="footer-note">Configura VITE_WEBHOOK_URL en Vercel para activar el guardado automático</p>
          </div>
        )}
      </div>
    </div>
  );
}
