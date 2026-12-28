import { useState } from 'react';
import { X } from 'lucide-react';

interface ReferenceOverlayProps {
  onClose: () => void;
}

const REFERENCE_IMAGE_URL = '/assets/aistudio/image_44e3b8bb-878e-4ddb-90c8-c2c8f650e806_0_a0faf2c7.png';

export function ReferenceOverlay({ onClose }: ReferenceOverlayProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <aside
      className="fixed top-16 right-4 z-20 w-[230px] rounded-lg bg-[#14171d] border border-[#2a303c] shadow-[0_12px_32px_rgba(0,0,0,0.5)] overflow-hidden"
      aria-label="Reference image comparison"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#232833]">
        <span className="text-xs font-medium text-[#d4dae4]">Reference Input</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reference image"
          className="p-0.5 rounded text-[#8e98aa] hover:text-white hover:bg-[#242936] transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="bg-[#090a0d] p-2 flex items-center justify-center">
        {imgError ? (
          <div className="w-full h-56 flex items-center justify-center text-xs text-[#8e98aa] text-center px-3">
            Reference image unavailable
          </div>
        ) : (
          <img
            src={REFERENCE_IMAGE_URL}
            alt="Original FICTOR T-pose streetwear character reference"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full max-h-[290px] object-contain rounded"
          />
        )}
      </div>
    </aside>
  );
}
