import { loginUser, registerUser } from '../services/auth.service.js';
import { toSafeUser } from '../utils/serializers.js';

/** POST /api/auth/register */
export async function register(req, res) {
  const { name, email, password } = req.validated.body;
  const user = await registerUser({ name, email, password });

  res.status(201).json({
    success: true,
    message: 'User registered successfully.',
    data: { user },
  });
}

/** POST /api/auth/login */
export async function login(req, res) {
  const { email, password } = req.validated.body;
  const result = await loginUser({ email, password });

  res.status(200).json({
    success: true,
    message: 'Login successful.',
    data: result,
  });
}

/** GET /api/auth/me */
export function getMe(req, res) {
  res.status(200).json({
    success: true,
    message: 'Authenticated user profile.',
    data: { user: toSafeUser(req.user) },
  });
}
