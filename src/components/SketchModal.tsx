import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Pen, RotateCcw, Square, Trash2, X } from 'lucide-react';
import type { AttachmentItem } from '../types/app';

interface SketchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAttachSketch: (att: AttachmentItem) => void;
}

const SWATCHES = ['#F5F5F4', '#60A5FA', '#10B981', '#F59E0B', '#E14D6A'];

export const SketchModal: React.FC<SketchModalProps> = ({
  isOpen,
  onClose,
  onAttachSketch,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<'pen' | 'rect' | 'eraser'>('pen');
  const [color, setColor] = useState<string>('#F5F5F4');
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const historyRef = useRef<string[]>([]);
  const startPtRef = useRef<{ x: number; y: number } | null>(null);
  const snapshotBeforeRectRef = useRef<ImageData | null>(null);

  const resetCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#141413';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [canvas.toDataURL('image/png')];
  };

  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(resetCanvas, 20);
    return () => window.clearTimeout(t);
  }, [isOpen]);

  if (!isOpen) return null;

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getCoords(e);
    setIsDrawing(true);
    startPtRef.current = pt;

    if (tool === 'rect') {
      snapshotBeforeRectRef.current = ctx.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
      );
      return;
    }

    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tool === 'eraser' ? '#141413' : color;
    ctx.lineWidth = tool === 'eraser' ? 18 : 3;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getCoords(e);

    if (tool === 'rect' && startPtRef.current && snapshotBeforeRectRef.current) {
      ctx.putImageData(snapshotBeforeRectRef.current, 0, 0);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(
        startPtRef.current.x,
        startPtRef.current.y,
        pt.x - startPtRef.current.x,
        pt.y - startPtRef.current.y
      );
      return;
    }

    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    snapshotBeforeRectRef.current = null;
    startPtRef.current = null;
    if (canvasRef.current) {
      historyRef.current.push(canvasRef.current.toDataURL('image/png'));
      if (historyRef.current.length > 20) historyRef.current.shift();
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length <= 1) return;
    historyRef.current.pop();
    const prev = historyRef.current[historyRef.current.length - 1];
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = prev;
  };

  const handleAttach = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const b64 = dataUrl.split(',')[1] || '';
      const name = `KIMA Sketch ${new Date().toTimeString().slice(0, 5).replace(':', '-')}.png`;
      if (window.kimaAPI?.files) {
        const inspected = await window.kimaAPI.files.inspectBuffer({
          name,
          mimeType: 'image/png',
          size: Math.round((b64.length * 3) / 4),
          base64Data: b64,
          width: canvas.width,
          height: canvas.height,
        });
        onAttachSketch({
          ...inspected,
          sourceType: 'sketch',
          semanticLabel: 'UI Sketch',
        });
      } else {
        onAttachSketch({
          id: `sketch-${Date.now()}`,
          name,
          size: b64.length,
          type: 'image/png',
          category: 'image',
          badgeLabel: 'Sketch',
          dataBase64: b64,
          width: canvas.width,
          height: canvas.height,
          sourceType: 'sketch',
          checked: true,
          semanticLabel: 'UI Sketch',
        });
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="KIMA Sketch Canvas"
      className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[740px] max-w-full rounded-2xl bg-[#222220] border border-white/[0.12] shadow-[0_24px_65px_rgba(0,0,0,0.75)] overflow-hidden"
      >
        <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Pen className="w-4 h-4 text-[#A8A29E]" />
            <span className="text-[13.5px] font-semibold text-[#F5F5F4]">
              KIMA Sketch
            </span>
            <span className="text-[11.5px] text-[#8E8E87]">
              Draw a wireframe or diagram to attach straight to chat
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sketch"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 bg-[#1B1B19] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTool('pen')}
              className={`h-7 px-2.5 rounded-lg text-[12px] inline-flex items-center gap-1.5 cursor-pointer ${
                tool === 'pen'
                  ? 'bg-[#353532] text-white'
                  : 'text-[#9B9B96] hover:text-white'
              }`}
            >
              <Pen className="w-3.5 h-3.5" />
              <span>Pen</span>
            </button>
            <button
              type="button"
              onClick={() => setTool('rect')}
              className={`h-7 px-2.5 rounded-lg text-[12px] inline-flex items-center gap-1.5 cursor-pointer ${
                tool === 'rect'
                  ? 'bg-[#353532] text-white'
                  : 'text-[#9B9B96] hover:text-white'
              }`}
            >
              <Square className="w-3.5 h-3.5" />
              <span>Box</span>
            </button>
            <button
              type="button"
              onClick={() => setTool('eraser')}
              className={`h-7 px-2.5 rounded-lg text-[12px] inline-flex items-center gap-1.5 cursor-pointer ${
                tool === 'eraser'
                  ? 'bg-[#353532] text-white'
                  : 'text-[#9B9B96] hover:text-white'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Eraser</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {SWATCHES.map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => {
                  setColor(sw);
                  if (tool === 'eraser') setTool('pen');
                }}
                aria-label={`Color ${sw}`}
                style={{ backgroundColor: sw }}
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  color === sw && tool !== 'eraser'
                    ? 'ring-2 ring-white scale-110'
                    : 'opacity-80 hover:opacity-100'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[12px] text-[#E6E6E1] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={resetCanvas}
              className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[12px] text-[#E6E6E1] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="p-3 bg-[#191918] flex justify-center">
          <canvas
            ref={canvasRef}
            width={680}
            height={380}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="w-full max-w-[680px] aspect-[17/9.5] rounded-xl border border-white/[0.10] cursor-crosshair touch-none"
          />
        </div>

        <div className="px-4 py-2.5 border-t border-white/[0.08] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg text-[12.5px] text-[#B5B5AE] hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleAttach()}
            className="h-8 px-4 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12.5px] font-medium cursor-pointer"
          >
            {isSubmitting ? 'Attaching...' : 'Attach Sketch'}
          </button>
        </div>
      </div>
    </div>
  );
};
