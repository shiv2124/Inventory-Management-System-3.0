// No I/O: validation must finish before a submit handler can call any service.
export function formIssue(container) {
  for(const field of container.querySelectorAll('input,textarea,select,button[aria-required=true]')) {
    if (!field.disabled && field.matches?.('[aria-required=true][data-empty=true]')) {
      return {field, message: 'Select ' + (field.getAttribute('aria-label') || 'a value') + '.'};
    }
    if(field.disabled || ['hidden','radio','submit','button','search'].includes(field.type))continue;
    const label=field.getAttribute('aria-label') || field.labels?.[0]?.textContent?.replace('*','').trim() || field.closest('div')?.querySelector('label')?.textContent?.replace('*','').trim() || field.placeholder || 'This field';
    let message='';const text=field.value.trim();
    if(field.type==='checkbox'){if(field.required&&!field.checked)return {field,message:`${label} must be confirmed.`};continue;}
    if(field.required && !text)message=`${label} is required.`;
    else if(field.maxLength>0&&field.value.length>field.maxLength)message=`${label} must be ${field.maxLength} characters or fewer.`;
    else if(text&&field.type==='number'){
      const n=Number(text),min=Number(field.dataset?.min ?? field.min ?? 0),max=Number(field.max);
      if(!Number.isFinite(n)||(field.max!==''&&n>max))message=`Enter a valid ${label.toLowerCase()}.`;
      else if(n<min)message=`${label} must be at least ${min}.`;
      else if(field.step==='1'&&!Number(field.dataset?.precision)&&!Number.isInteger(n))message=`${label} must be a whole number.`;
    }
    else if(text&&field.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(text)||(field.min&&text<field.min)||(field.max&&text>field.max)))message=`${label} must be a valid date between ${field.min} and ${field.max}.`;
    else if(text&&field.pattern){try{if(!new RegExp(`^(?:${field.pattern})$`).test(text))message=`Enter a valid ${label.toLowerCase()}.`;}catch{/* invalid app pattern is handled by its explicit validator */}}
    if(message)return {field,message};
  }
  return null;
}
