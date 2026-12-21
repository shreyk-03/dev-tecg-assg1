import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./api/auth.js', () => ({
  loginRequest: vi.fn(),
  registerRequest: vi.fn(),
  getCurrentUser: vi.fn(),
}));

import App from './App.jsx';
import { getCurrentUser, loginRequest, registerRequest } from './api/auth.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { ApiError, apiClient } from './lib/api.js';
import { validateLoginForm, validateRegisterForm } from './lib/validation.js';

const TOKEN_KEY = 'task_team_access_token';
const TIMESTAMP = '2026-12-20T10:00:00.000Z';

function makeUser(overrides = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Demo Member',
    email: 'demo@example.com',
    role: 'TEAM_MEMBER',
    isActive: true,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

const adminUser = () =>
  makeUser({
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'ADMIN',
  });
const managerUser = () =>
  makeUser({
    id: '44444444-4444-4444-8444-444444444444',
    name: 'Manager User',
    email: 'manager@example.com',
    role: 'MANAGER',
  });
const memberUser = () => makeUser();

function renderApp(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

let originalAdapter;

beforeEach(() => {
  originalAdapter = apiClient.defaults.adapter;
});

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
});

describe('validation helpers', () => {
  it('validates login fields', () => {
    expect(validateLoginForm({ email: '', password: '' })).toEqual({
      email: 'Email is required',
      password: 'Password is required',
    });
    expect(validateLoginForm({ email: 'not-an-email', password: 'x' })).toEqual({
      email: 'Enter a valid email address',
    });
    expect(validateLoginForm({ email: 'demo@example.com', password: 'x' })).toEqual({});
  });

  it('validates registration fields and password confirmation', () => {
    expect(validateRegisterForm({ name: '', email: '', password: '', confirmPassword: '' })).toEqual({
      name: 'Name is required',
      email: 'Email is required',
      password: 'Password is required',
      confirmPassword: 'Please confirm your password',
    });
    expect(
      validateRegisterForm({
        name: 'Demo',
        email: 'demo@example.com',
        password: 'short',
        confirmPassword: 'short',
      }).password,
    ).toBe('Password must be at least 8 characters');
    expect(
      validateRegisterForm({
        name: 'Demo',
        email: 'demo@example.com',
        password: 'onlyletters',
        confirmPassword: 'onlyletters',
      }).password,
    ).toBe('Password must contain at least one letter and one number');
    expect(
      validateRegisterForm({
        name: 'Demo',
        email: 'demo@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass124',
      }).confirmPassword,
    ).toBe('Passwords do not match');
    expect(
      validateRegisterForm({
        name: 'Demo',
        email: 'demo@example.com',
        password: 'StrongPass123',
        confirmPassword: 'StrongPass123',
      }),
    ).toEqual({});
  });
});

describe('Login page', () => {
  it('shows validation errors and does not call the API for empty fields', async () => {
    const user = userEvent.setup();
    renderApp(['/login']);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(loginRequest).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'somepassword');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(loginRequest).not.toHaveBeenCalled();
  });

  it('signs in, stores the token, and opens the dashboard with role navigation', async () => {
    const user = userEvent.setup();
    loginRequest.mockResolvedValue({
      token: 'jwt-token',
      tokenType: 'Bearer',
      expiresIn: '1h',
      user: memberUser(),
    });
    renderApp(['/login']);

    await user.type(screen.getByLabelText('Email'), 'demo@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Demo Member' }),
    ).toBeInTheDocument();
    expect(loginRequest).toHaveBeenCalledWith({
      email: 'demo@example.com',
      password: 'StrongPass123',
    });
    expect(window.localStorage.getItem(TOKEN_KEY)).toBe('jwt-token');

    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(nav).toHaveTextContent('Dashboard');
    expect(nav).toHaveTextContent('Projects');
    expect(nav).toHaveTextContent('My Tasks');
    expect(nav).not.toHaveTextContent('Users');
    expect(screen.getByText('Team member')).toBeInTheDocument();
  });

  it('shows the API error for invalid credentials and stays on the login page', async () => {
    const user = userEvent.setup();
    loginRequest.mockRejectedValue(
      new ApiError('Invalid email or password.', { status: 401 }),
    );
    renderApp(['/login']);

    await user.type(screen.getByLabelText('Email'), 'demo@example.com');
    await user.type(screen.getByLabelText('Password'), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password.',
    );
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('shows the inactive account message from the API', async () => {
    const user = userEvent.setup();
    loginRequest.mockRejectedValue(
      new ApiError('This account is inactive. Contact an administrator.', { status: 403 }),
    );
    renderApp(['/login']);

    await user.type(screen.getByLabelText('Email'), 'demo@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This account is inactive. Contact an administrator.',
    );
  });

  it('can show and hide the password', async () => {
    const user = userEvent.setup();
    renderApp(['/login']);
    const passwordInput = screen.getByLabelText('Password');

    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('disables the submit button while loading and prevents duplicate calls', async () => {
    const user = userEvent.setup();
    loginRequest.mockReturnValue(new Promise(() => {}));
    renderApp(['/login']);

    await user.type(screen.getByLabelText('Email'), 'demo@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const pendingButton = screen.getByRole('button', { name: 'Signing in...' });
    expect(pendingButton).toBeDisabled();
    await user.click(pendingButton);
    expect(loginRequest).toHaveBeenCalledTimes(1);
  });
});

describe('Registration page', () => {
  it('requires valid fields and a matching password confirmation', async () => {
    const user = userEvent.setup();
    renderApp(['/register']);

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByText('Please confirm your password')).toBeInTheDocument();
    expect(registerRequest).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Name'), 'Demo User');
    await user.type(screen.getByLabelText('Email'), 'demo@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass124');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(registerRequest).not.toHaveBeenCalled();
  });

  it('registers without a role field and redirects to login', async () => {
    const user = userEvent.setup();
    registerRequest.mockResolvedValue(memberUser());
    renderApp(['/register']);

    await user.type(screen.getByLabelText('Name'), '  Demo User  ');
    await user.type(screen.getByLabelText('Email'), 'demo@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Account created successfully. Sign in to continue.',
    );
    expect(screen.getByLabelText('Email')).toHaveValue('demo@example.com');

    expect(registerRequest).toHaveBeenCalledTimes(1);
    const sent = registerRequest.mock.calls[0][0];
    expect(sent).toEqual({
      name: 'Demo User',
      email: 'demo@example.com',
      password: 'StrongPass123',
    });
    expect(sent).not.toHaveProperty('role');
  });

  it('shows the API error when registration fails', async () => {
    const user = userEvent.setup();
    registerRequest.mockRejectedValue(
      new ApiError('An account with this email already exists.', { status: 409 }),
    );
    renderApp(['/register']);

    await user.type(screen.getByLabelText('Name'), 'Demo User');
    await user.type(screen.getByLabelText('Email'), 'demo@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists.',
    );
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
  });
});

describe('Auth state and protected routes', () => {
  it('redirects an unauthenticated user to login', async () => {
    renderApp(['/projects']);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it('returns to the requested page after login', async () => {
    const user = userEvent.setup();
    loginRequest.mockResolvedValue({
      token: 'jwt-token',
      user: managerUser(),
    });
    renderApp(['/projects']);

    await screen.findByRole('heading', { name: 'Sign in' });
    await user.type(screen.getByLabelText('Email'), 'manager@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Projects' })).toBeInTheDocument();
  });

  it('restores the session with /me once, even in StrictMode', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'stored-token');
    getCurrentUser.mockResolvedValue(adminUser());

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/dashboard']}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </StrictMode>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Admin User' }),
    ).toBeInTheDocument();
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(nav).toHaveTextContent('Users');
    expect(nav).not.toHaveTextContent('My Tasks');
  });

  it('clears an invalid stored token when /me fails', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'expired-token');
    getCurrentUser.mockRejectedValue(new ApiError('Invalid or expired token.', { status: 401 }));

    renderApp(['/dashboard']);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('does not call /me when there is no stored token', async () => {
    renderApp(['/']);

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it('sends a signed-in user from login to the dashboard', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'stored-token');
    getCurrentUser.mockResolvedValue(memberUser());

    renderApp(['/login']);

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Demo Member' }),
    ).toBeInTheDocument();
  });

  it('hides admin-only pages from a manager and redirects to the dashboard', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'stored-token');
    getCurrentUser.mockResolvedValue(managerUser());

    renderApp(['/users']);

    expect(
      await screen.findByRole('heading', { name: 'Welcome, Manager User' }),
    ).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(nav).toHaveTextContent('Dashboard');
    expect(nav).toHaveTextContent('Projects');
    expect(nav).not.toHaveTextContent('Users');
    expect(nav).not.toHaveTextContent('My Tasks');
  });

  it('logs out, clears the token, and returns to login', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(TOKEN_KEY, 'stored-token');
    getCurrentUser.mockResolvedValue(memberUser());

    renderApp(['/dashboard']);
    await screen.findByRole('heading', { name: 'Welcome, Demo Member' });

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});

describe('API client integration', () => {
  it('attaches the Bearer token, keeps 403 errors, and does not clear the session', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'token-123');
    let seenConfig;
    apiClient.defaults.adapter = async (config) => {
      seenConfig = config;
      const error = new Error('Request failed with status code 403');
      error.config = config;
      error.response = {
        status: 403,
        data: { success: false, message: 'Forbidden', errors: [] },
      };
      throw error;
    };

    await expect(apiClient.get('/projects')).rejects.toMatchObject({
      status: 403,
      message: 'Forbidden',
      errors: [],
    });

    expect(seenConfig.headers.Authorization).toBe('Bearer token-123');
    expect(window.localStorage.getItem(TOKEN_KEY)).toBe('token-123');
  });

  it('keeps field errors from the backend error response', async () => {
    const errors = [{ path: 'email', message: 'Enter a valid email address' }];
    apiClient.defaults.adapter = async (config) => {
      const error = new Error('Request failed with status code 400');
      error.config = config;
      error.response = {
        status: 400,
        data: { success: false, message: 'Validation failed', errors },
      };
      throw error;
    };

    const failure = await apiClient.post('/auth/login', {}).catch((error) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure.status).toBe(400);
    expect(failure.message).toBe('Validation failed');
    expect(failure.errors).toEqual(errors);
  });

  it('does not clear the session for a 401 from login', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'token-123');
    apiClient.defaults.adapter = async (config) => {
      const error = new Error('Request failed with status code 401');
      error.config = config;
      error.response = {
        status: 401,
        data: { success: false, message: 'Invalid email or password.', errors: [] },
      };
      throw error;
    };

    await expect(apiClient.post('/auth/login', {})).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password.',
    });
    expect(window.localStorage.getItem(TOKEN_KEY)).toBe('token-123');
  });

  it('clears the session and redirects to login on a protected 401', async () => {
    window.localStorage.setItem(TOKEN_KEY, 'stored-token');
    getCurrentUser.mockResolvedValue(memberUser());
    renderApp(['/dashboard']);

    await screen.findByRole('heading', { name: 'Welcome, Demo Member' });

    apiClient.defaults.adapter = async (config) => {
      const error = new Error('Request failed with status code 401');
      error.config = config;
      error.response = {
        status: 401,
        data: { success: false, message: 'Invalid or expired token.', errors: [] },
      };
      throw error;
    };

    await act(async () => {
      await apiClient.get('/projects').catch(() => {});
    });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your session has expired. Please sign in again.',
    );
  });
});
