/**
 * Frontend form validation rules. They match the backend rules in
 * server/src/validators/auth.validator.js. The backend stays the source of
 * truth; these checks only give quick feedback before a request is sent.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateName(value) {
  const name = String(value ?? '').trim();
  if (!name) return 'Name is required';
  if (name.length < 2) return 'Name must be at least 2 characters';
  if (name.length > 120) return 'Name must be at most 120 characters';
  return '';
}

export function validateEmail(value) {
  const email = String(value ?? '').trim();
  if (!email) return 'Email is required';
  if (email.length > 255) return 'Email must be at most 255 characters';
  if (!EMAIL_PATTERN.test(email)) return 'Enter a valid email address';
  return '';
}

export function validateNewPassword(value) {
  const password = String(value ?? '');
  if (!password) return 'Password is required';
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (new TextEncoder().encode(password).length > 72) {
    return 'Password must be at most 72 bytes';
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must contain at least one letter and one number';
  }
  return '';
}

export function validateLoginForm({ email, password }) {
  const errors = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  if (!String(password ?? '')) errors.password = 'Password is required';
  return errors;
}

export function validateRegisterForm({ name, email, password, confirmPassword }) {
  const errors = {};
  const nameError = validateName(name);
  if (nameError) errors.name = nameError;
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  const passwordError = validateNewPassword(password);
  if (passwordError) errors.password = passwordError;
  if (!confirmPassword) {
    errors.confirmPassword = 'Please confirm your password';
  } else if (password !== confirmPassword) {
    errors.confirmPassword = 'Passwords do not match';
  }
  return errors;
}
