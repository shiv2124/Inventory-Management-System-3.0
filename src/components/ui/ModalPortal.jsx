import { createPortal } from 'react-dom';
import { createContext, useContext, useLayoutEffect, useRef, useId } from 'react';

const openLayers = [];
const ModalDepth = createContext(0);
let backgroundWasInert = false;
let pointerInteraction = false;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => { pointerInteraction = true; }, true);
  document.addEventListener('keydown', () => { pointerInteraction = false; }, true);
}

function updateLayers() {
  const topLayer = openLayers.reduce((top, layer) => !top || layer.depth >= top.depth ? layer : top, null);
  openLayers.forEach(layer => { layer.node.inert = layer !== topLayer; });
}

// Render overlays outside page spacing, scroll containers and stacking contexts.
export default function ModalPortal({ children, onClose, suppressRestoreFocusRing = false }) {
  const layerRef = useRef(null);
  const openerRef=useRef(typeof document==='undefined'?null:document.activeElement);
  const titleId=useId();
  const depth = useContext(ModalDepth);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const opener=openerRef.current;
    const dialog=layer.querySelector('.fixed.inset-0 > div');
    if(dialog){dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');const heading=dialog.querySelector('h2,h3');if(heading){heading.id=heading.id||titleId;dialog.setAttribute('aria-labelledby',heading.id);}}
    const background = document.getElementById('root');
    if (!openLayers.length) {
      document.documentElement.classList.add('modal-open');
      backgroundWasInert = background?.inert || false;
      if (background) background.inert = true;
    }
    const entry = { node: layer, depth };
    openLayers.push(entry);
    updateLayers();
    return () => {
      const index = openLayers.indexOf(entry);
      if (index !== -1) openLayers.splice(index, 1);
      layer.inert = false;
      updateLayers();
      if (!openLayers.length) {
        document.documentElement.classList.remove('modal-open');
        if (background) background.inert = backgroundWasInert;
      }
      requestAnimationFrame(() => {
        // React development mode can replay the effect while the layer is still mounted.
        if (layer.isConnected) return;
        if (!opener?.isConnected || opener.closest('[inert]')) return;
        if ((suppressRestoreFocusRing || pointerInteraction) && opener.matches('button, [role="button"], tr, [tabindex]')) {
          opener.removeAttribute('data-pointer-focus');
          opener.setAttribute('data-pointer-focus', '');
          const clearPointerFocus = () => {
            opener.removeAttribute('data-pointer-focus');
            opener.removeEventListener('blur', clearPointerFocus);
            opener.removeEventListener('keydown', clearPointerFocus);
          };
          opener.addEventListener('blur', clearPointerFocus);
          opener.addEventListener('keydown', clearPointerFocus);
        }
        if (document.activeElement !== document.body && document.activeElement !== opener) return;
        opener.focus({ preventScroll: true });
      });
    };
  }, [depth,titleId,suppressRestoreFocusRing]);

  const backdrop = useRef(null);
  const layer = <div ref={layerRef} data-modal-layer="" className="modal-layer" onPointerDownCapture={event => {
    if (event.target.closest('[data-modal-layer]') !== layerRef.current) return;
    backdrop.current = event.button === 0 && event.target.matches('.fixed.inset-0') ? event.target : null;
  }} onPointerCancelCapture={() => { backdrop.current = null; }} onClickCapture={event => {
    // A nested portal is a different layer, even though React bubbles its events here.
    if (event.target.closest('[data-modal-layer]') !== layerRef.current) return;
    if (event.target.matches('.fixed.inset-0') && onClose) {
      event.stopPropagation();
      const startedHere = backdrop.current === event.target;
      backdrop.current = null;
      if (!startedHere) return;
      if(layerRef.current.querySelector('[aria-busy="true"]'))return;
      onClose();
    }
  }}>{children}</div>;
  return typeof document === 'undefined' ? children : createPortal(<ModalDepth.Provider value={depth + 1}>{layer}</ModalDepth.Provider>, document.body);
}
