export function validateEmail(email) {
  if (!email || !email.trim()) {
    return { isValid: false, message: 'Email address is required.' };
  }
  const cleanEmail = email.trim();
  if(cleanEmail.length>150)return {isValid:false,message:'Email address must be 150 characters or fewer.'};
  // Practical email syntax for store accounts (not a complete RFC parser).
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const [local,domain]=cleanEmail.split('@');
  if (!emailRegex.test(cleanEmail) || local?.length>64 || local?.startsWith('.') || local?.endsWith('.') || local?.includes('..') || !domain?.split('.').every(part=>part.length<=63 && /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(part))) {
    return { isValid: false, message: 'Please enter a valid email address (e.g. name@domain.com).' };
  }
  return { isValid: true, message: '' };
}

export function validatePassword(newPassword, oldPassword = null) {
  if (!newPassword) {
    return { isValid: false, message: 'Password is required.' };
  }
  if(newPassword.length>64)return {isValid:false,message:'Password must be 64 characters or fewer.'};
  const specialCharRegex = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/;
  const missing = [
    [newPassword.length >= 8, 'at least 8 characters'],
    [/[A-Z]/.test(newPassword), 'an uppercase letter'],
    [/[a-z]/.test(newPassword), 'a lowercase letter'],
    [/\d/.test(newPassword), 'a number (0–9)'],
    [specialCharRegex.test(newPassword), 'a special character (e.g. !@#$%&*)'],
  ].filter(([valid]) => !valid).map(([, requirement]) => requirement);
  if (missing.length) return { isValid: false, message: `Password must include ${missing.join(', ')}.` };
  // Must NOT match the old/previous password
  if (oldPassword && newPassword === oldPassword) {
    return { isValid: false, message: 'New password cannot be the same as your current or previous password.' };
  }
  return { isValid: true, message: '' };
}
