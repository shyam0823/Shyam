import React, { useRef, useState, useEffect } from "react";
import "./SignaturePage.css";

export default function SignaturePage() {
  const canvasRef = useRef(null);
  const [showOverlay, setShowOverlay] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [paths, setPaths] = useState([]);
  const [currentPath, setCurrentPath] = useState([]);

  // initialize canvas when overlay opens
  useEffect(() => {
    if (!showOverlay) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    setPaths([]);
  }, [showOverlay]);

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    return { x: p.clientX - rect.left, y: p.clientY - rect.top };
  };

  const startDraw = (e) => {
    e.preventDefault();
    const { x, y } = getPos(e);
    const ctx = canvasRef.current.getContext("2d");
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setCurrentPath([{ x, y }]);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const { x, y } = getPos(e);
    const ctx = canvasRef.current.getContext("2d");
    ctx.lineTo(x, y);
    ctx.stroke();
    setCurrentPath((p) => [...p, { x, y }]);
  };

  const stopDraw = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    // Only push non-empty paths
    if (currentPath && currentPath.length) setPaths((p) => [...p, currentPath]);
    setCurrentPath([]);
  };

  const clearCanvas = () => {
    const ctx = canvasRef.current.getContext("2d");
    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    setPaths([]);
  };

  const saveSignature = () => {
    // If the user drew only in currentPath (not yet pushed), consider it
    const effectivePaths = paths.length === 0 && currentPath.length ? [currentPath] : paths;
    if (effectivePaths.length === 0) {
      alert("Draw first");
      return;
    }
    const url = canvasRef.current.toDataURL("image/png");
    setSignatureUrl(url);
    setShowOverlay(false);
  };

  return (
    <div className="signature-embed">
      <div className="sig-card">
        <div className="sig-card-left">
          <h3 className="sig-card-title">Signature</h3>
          <p className="sig-card-desc muted">Set your digital signature for documents</p>
        </div>

        <div className="sig-card-right">
          <div className="sig-box">
            {signatureUrl ? (
              <img src={signatureUrl} alt="Signature" className="sig-image" />
            ) : (
              <button className="set-btn" onClick={() => setShowOverlay(true)}>
                Set Your Digital Signature
              </button>
            )}
          </div>

          {signatureUrl && (
            <div className="sig-btn-row">
              <button className="set-btn" onClick={() => setShowOverlay(true)}>
                Update Signature
              </button>
              <button
                className="del-btn"
                onClick={() => {
                  setSignatureUrl(null);
                }}
              >
                Delete Signature
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Overlay */}
      {showOverlay && (
        <div
          className="sig-draw-overlay"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => e.target === e.currentTarget && setShowOverlay(false)}
        >
          <div className="sig-draw-card" onMouseDown={(e) => e.stopPropagation()}>
            <div className="sig-draw-head">
              <div style={{ fontWeight: 700 }}>Draw your signature</div>
              <div className="muted small">Use mouse or touch — press Save when done</div>
            </div>

            <canvas
              ref={canvasRef}
              width={720}
              height={200}
              className="sig-canvas"
              onMouseDown={startDraw}
              onMouseMove={draw}
              onMouseUp={stopDraw}
              onMouseLeave={stopDraw}
              onTouchStart={startDraw}
              onTouchMove={draw}
              onTouchEnd={stopDraw}
              style={{ touchAction: "none", background: "#fff", borderRadius: 10 }}
            />

            <div className="sig-btn-row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button className="del-btn" onClick={clearCanvas}>
                Clear
              </button>
              <button className="del-btn" onClick={() => setShowOverlay(false)}>
                Cancel
              </button>
              <button className="set-btn" onClick={saveSignature}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
