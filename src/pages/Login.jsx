import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';
import '../App.css';
import vhpaLogo from '../assets/vhpa-logo.png';
import balviharLogo from '../assets/balvihar-logo.png';

function Login({ setUserData }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();

  // Base directory for Staff + Class 201B Students (formerly Class 201)
  const baseDirectory = {
    // Admin
    'admin@balvihar.org': { id: 'BV-ADM-01', role: 'Admin' },

    // Named Teachers
    'smita@balvihar.org': { id: 'BV-TCH-01', role: 'Teacher' },
    'jayant@balvihar.org': { id: 'BV-TCH-02', role: 'Teacher' },
    'manju@balvihar.org': { id: 'BV-TCH-03', role: 'Teacher' },

    // General Teacher Assistants / Volunteers
    'volunteer@balvihar.org': { id: 'BV-TA-01', role: 'Teacher Assistant' },
    'ta@balvihar.org': { id: 'BV-TA-02', role: 'Teacher Assistant' },

    // Class 201B Students (automatically mapped from legacy Class 201)
    'ashpal.s@balvihar.org': { id: 'BV201B-01', role: 'Student' },
    'krishna.s@balvihar.org': { id: 'BV201B-02', role: 'Student' },
    'vani.g@balvihar.org': { id: 'BV201B-03', role: 'Student' },
    'prathmesh.a@balvihar.org': { id: 'BV201B-04', role: 'Student' },
    'aarnik.r@balvihar.org': { id: 'BV201B-05', role: 'Student' },
    'anaisha.k@balvihar.org': { id: 'BV201B-06', role: 'Student' },
    'avani.b@balvihar.org': { id: 'BV201B-07', role: 'Student' },
    'shaurya.b@balvihar.org': { id: 'BV201B-08', role: 'Student' },
    'anaya.t@balvihar.org': { id: 'BV201B-09', role: 'Student' },

    // Legacy Class 201 staff logins automatically map to 201B
    '201teacher@balvihar.org': { id: 'BV-TCH-201B', role: 'Teacher' },
    '201volunteer@balvihar.org': { id: 'BV-TA-201B', role: 'Teacher Assistant' },
  };

  // Exact confirmed class list and student headcounts (201B updated to 9)
  const classCounts = {
    '100': 1,
    '101': 7,
    '101A': 5,
    '102': 6,
    '103': 9,
    '201A': 6,
    '201B': 9,
    '202': 9,
    '203': 5,
    '301': 4,
    '302': 7,
    'Gujarati': 1,
  };

  // Auto-generate class teachers, teacher assistants, and students based on exact headcounts
  const userDirectory = (() => {
    const dir = { ...baseDirectory };

    Object.entries(classCounts).forEach(([cls, count]) => {
      const clsKey = cls.toLowerCase();
      // Existing format
      dir[`${clsKey}teacher@balvihar.org`] = {
        id: `BV-TCH-${cls.toUpperCase()}`,
        role: 'Teacher',
      };
      dir[`${clsKey}volunteer@balvihar.org`] = {
        id: `BV-TA-${cls.toUpperCase()}`,
        role: 'Teacher Assistant',
      };

      // New hyphenated format (teacher-100@balvihar.org, volunteer-100@balvihar.org, etc.)
      dir[`teacher-${clsKey}@balvihar.org`] = {
        id: `BV-TCH-${cls.toUpperCase()}`,
        role: 'Teacher',
      };
      dir[`volunteer-${clsKey}@balvihar.org`] = {
        id: `BV-TA-${cls.toUpperCase()}`,
        role: 'Teacher Assistant',
      };

      for (let i = 1; i <= count; i++) {
        const num = String(i).padStart(2, '0');
        dir[`bv-${clsKey}-${num}@balvihar.org`] = {
          id: `BV${cls.toUpperCase()}-${num}`,
          role: 'Student',
        };
      }
    });

    // Also map legacy bv-201-01..09@balvihar.org emails to BV201B-01..09
    for (let i = 1; i <= 9; i++) {
      const num = String(i).padStart(2, '0');
      dir[`bv-201-${num}@balvihar.org`] = {
        id: `BV201B-${num}`,
        role: 'Student',
      };
    }

    return dir;
  })();

  const getUserProfile = (email) => {
    const cleanEmail = email.trim().toLowerCase();

    if (userDirectory[cleanEmail]) {
      return userDirectory[cleanEmail];
    }

    // Pattern match for <class>teacher@balvihar.org (maps legacy 201 -> 201B)
    const classTeacherMatch = cleanEmail.match(/^([a-z0-9]+)teacher@balvihar\.org$/);
    if (classTeacherMatch) {
      const cls = classTeacherMatch[1].toUpperCase();
      return {
        id: `BV-TCH-${cls === '201' ? '201B' : cls}`,
        role: 'Teacher',
      };
    }

    // Pattern match for <class>volunteer@balvihar.org (maps legacy 201 -> 201B)
    const classTAMatch = cleanEmail.match(/^([a-z0-9]+)volunteer@balvihar\.org$/);
    if (classTAMatch) {
      const cls = classTAMatch[1].toUpperCase();
      return {
        id: `BV-TA-${cls === '201' ? '201B' : cls}`,
        role: 'Teacher Assistant',
      };
    }

    // Pattern match for teacher-<class>@balvihar.org
    const hyphenTeacherMatch = cleanEmail.match(/^teacher-([a-z0-9]+)@balvihar\.org$/);
    if (hyphenTeacherMatch) {
      const cls = hyphenTeacherMatch[1].toUpperCase();
      return {
        id: `BV-TCH-${cls === '201' ? '201B' : cls}`,
        role: 'Teacher',
      };
    }

    // Pattern match for volunteer-<class>@balvihar.org
    const hyphenTAMatch = cleanEmail.match(/^volunteer-([a-z0-9]+)@balvihar\.org$/);
    if (hyphenTAMatch) {
      const cls = hyphenTAMatch[1].toUpperCase();
      return {
        id: `BV-TA-${cls === '201' ? '201B' : cls}`,
        role: 'Teacher Assistant',
      };
    }

    // Pattern match for bv-<class>-XX@balvihar.org (maps legacy 201 -> 201B)
    const studentMatch = cleanEmail.match(/^bv-([a-z0-9]+)-(\d{2})@balvihar\.org$/);
    if (studentMatch) {
      const cls = studentMatch[1].toUpperCase();
      return {
        id: `BV${cls === '201' ? '201B' : cls}-${studentMatch[2]}`,
        role: 'Student',
      };
    }

    if (cleanEmail.startsWith('admin')) {
      return { id: 'BV-ADM-99', role: 'Admin' };
    } else if (cleanEmail.startsWith('teacher') || cleanEmail.startsWith('instructor')) {
      return { id: 'BV-TCH-99', role: 'Teacher' };
    } else if (cleanEmail.startsWith('ta') || cleanEmail.startsWith('volunteer')) {
      return { id: 'BV-TA-99', role: 'Teacher Assistant' };
    } else if (cleanEmail.startsWith('parent')) {
      return { id: 'BV-PAR-01', role: 'Parent' };
    }

    return { id: 'BV-STU-00', role: 'Student' };
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setLoading(true);

    let email = username.trim().toLowerCase();
    if (!email.includes('@')) {
      email = `${email}@balvihar.org`;
    }

    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      const profile = getUserProfile(user.email);

      if (setUserData) {
        setUserData({
          username: user.email,
          userId: profile.id,
          role: profile.role,
        });
      }

      navigate('/dashboard');
    } catch (error) {
      console.error('Firebase Auth Error:', error.code, error.message);

      if (
        error.code === 'auth/invalid-credential' ||
        error.code === 'auth/user-not-found' ||
        error.code === 'auth/wrong-password'
      ) {
        setErrorMessage('Invalid username or password. Please verify your credentials.');
      } else if (error.code === 'auth/invalid-email') {
        setErrorMessage('Invalid email format.');
      } else if (error.code === 'auth/too-many-requests') {
        setErrorMessage('Too many failed attempts. Please try again later.');
      } else if (error.code === 'auth/api-key-not-valid') {
        setErrorMessage('API key is invalid. Please verify your Firebase/Google Cloud key restrictions.');
      } else {
        setErrorMessage(`Login failed: ${error.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-wrapper">
      <div className="login-card-container">
        <div className="logos-row">
          <img
            src={vhpaLogo}
            alt="VHPA World Hindu Council of America"
            className="school-logo vhpa-logo"
          />
          <img
            src={balviharLogo}
            alt="Balvihar Educational Program"
            className="school-logo balvihar-logo"
          />
        </div>

        <h1 className="school-title">Balvihar Hindi School of Atlanta</h1>

        <div className="form-card">
          <h2 className="card-heading">Sign In to Your Account</h2>

          {errorMessage && (
            <div className="error-alert">
              <span>⚠️ {errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="input-group">
              <label htmlFor="username">Username / Email</label>
              <input
                id="username"
                type="text"
                placeholder="Enter your email"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (errorMessage) setErrorMessage('');
                }}
                required
              />
            </div>

            <div className="input-group">
              <label htmlFor="password">Password</label>
              <div className="password-wrapper">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  required
                />
                <button
                  type="button"
                  className="toggle-password"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Toggle password visibility"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#167946"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>

            <button type="submit" className="submit-button" disabled={loading}>
              {loading ? 'Logging in...' : 'Login'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default Login;