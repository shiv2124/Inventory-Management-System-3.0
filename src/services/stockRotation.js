export const STOCK_ROTATIONS = ['FIFO', 'FEFO'];
export const editableStockRotation = value => STOCK_ROTATIONS.includes(value || 'FIFO') ? value || 'FIFO' : '';
