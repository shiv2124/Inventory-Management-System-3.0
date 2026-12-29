import { validIdentifier } from './identifierPolicy.js';
// Shared browser/service limits. These are business limits, independent of storage limits.
export const FIELD_LIMITS = Object.freeze({ roleName:40, description:200, staffName:60, productName:100, categoryName:50, brandName:50, supplierName:100, email:150, password:64, sku:40, barcode:40, invoice:40, reference:100, note:250, address:250, gstin:15, phone:10, text:80, quantity:100000, money:1000000, reorder:10000 });
export function entityIssue(kind,data){
 if(kind==='products'&&data.sku!==undefined&&!validIdentifier(data.sku,'sku'))return 'SKU must be 3–32 uppercase letters, digits, hyphens or underscores, starting with a letter or digit.';
 if(kind==='products'&&data.barcode&&!validIdentifier(data.barcode,'barcode'))return 'Enter a valid 8, 12, 13 or 14 digit GTIN with a valid check digit.';
 const max={roles:40,users:60,categories:50,brands:50,products:100,suppliers:100}[kind]||100;
 if(typeof data.name==='string'&&(!data.name.trim()||data.name.length>max))return `Name must contain 1 to ${max} characters.`;
 if(kind==='roles'&&data.description?.length>200)return 'Role description must be 200 characters or fewer.';
 if(kind==='products'&&data.reorderLevel!==undefined&&(!Number.isInteger(data.reorderLevel)||data.reorderLevel<0||data.reorderLevel>10000))return 'Low stock alert must be a whole number between 0 and 10000.';
 return payloadIssue(data);
}
export function payloadIssue(value, path='') {
  if (!value || typeof value!=='object') return '';
  for (const [key,item] of Object.entries(value)) {
    const label=key.replace(/([A-Z])/g,' $1').replaceAll('_',' ');
    if (typeof item==='number' && (!Number.isFinite(item) || Math.abs(item)> (/(?:paise|total|subtotal|amount)/i.test(key)?100000000000:/(?:price|cost|mrp)/i.test(key)?FIELD_LIMITS.money:/(?:qty|quantity|stock|reorder)/i.test(key)?FIELD_LIMITS.quantity:Number.MAX_SAFE_INTEGER))) return `${label}: enter a finite value within the allowed limit.`;
    if (typeof item==='string') {
      if(/(?:qty|quantity|reorder|price|cost|mrp|amount)/i.test(key)&&item.trim()&&!Number.isFinite(Number(item)))return `${label}: enter a valid finite number.`;
      if(/(?:qty|quantity|stock)/i.test(key)&&Number(item)>100000)return `${label} cannot exceed 100000.`;
      if(/(?:price|cost|mrp)/i.test(key)&&Number(item)>1000000)return `${label} cannot exceed 1000000.`;
      const max=/(?:email)/i.test(key)?150:/(?:password)/i.test(key)?64:/(?:address)/i.test(key)?250:/(?:notes?|reason|description)/i.test(key)?250:/(?:sku|barcode|invoiceNumber|batchNumber)/i.test(key)?40:/(?:name)/i.test(key)?100:/(?:gstin)/i.test(key)?15:/(?:id|uid|key|stamp|time|date|version|permission)/i.test(key)?512:250;
      if(item.length>max)return `${label} must be ${max} characters or fewer.`;
    }
    if(item && typeof item==='object'){const issue=payloadIssue(item,path+'.'+key);if(issue)return issue;}
  }
  return '';
}
