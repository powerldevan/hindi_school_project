import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut, onAuthStateChanged } from 'firebase/auth';
import { ref, set, onValue } from 'firebase/database';
import { auth, rtdb } from '../firebase';
import './Dashboard.css';
import balviharLogo from '../assets/balvihar-logo.png';
import vhpaLogo from '../assets/vhpa-logo.png';

const STORAGE_KEY = 'balvihar_attendance_records_v1';
const AGENDA_STORAGE_KEY = 'balvihar_class_agendas_v1';

// Helper: automatically map any legacy BV201-01..09 attendance records into BV201B-01..09
const mapLegacy201To201B = (records) => {
  const mapped = { ...records };
  for (let i = 1; i <= 9; i++) {
    const num = String(i).padStart(2, '0');
    const legacyKey = `BV201-${num}`;
    const newKey = `BV201B-${num}`;
    if (mapped[legacyKey]) {
      mapped[newKey] = {
        ...(mapped[newKey] || {}),
        ...mapped[legacyKey],
      };
    }
  }
  return mapped;
};

function Dashboard({ role, username, userId }) {
  const navigate = useNavigate();
  const [authChecking, setAuthChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [activeTab, setActiveTab] = useState('Home');
  const [selectedSubItem, setSelectedSubItem] = useState('');
  const [selectedDateTab, setSelectedDateTab] = useState('August 23, 2026');
  const [calendarMonthIndex, setCalendarMonthIndex] = useState(0);

  // Active sub-document tab for Spelling Bee
  const [spellingBeeDocTab, setSpellingBeeDocTab] = useState('steps');

  // Sample Exam state (Class selector & Oral vs Written tab)
  const [sampleExamClass, setSampleExamClass] = useState('Class 201B');
  const [sampleExamPart, setSampleExamPart] = useState('oral');

  // Privacy toggle (Teachers/Admins can reveal names/emails if needed; hidden by default)
  const [showStudentInfo, setShowStudentInfo] = useState(false);

  // Save status indicator
  const [saveStatus, setSaveStatus] = useState('All changes saved');

  // Planner / Class Agenda Editor states
  const [customAgendas, setCustomAgendas] = useState(() => {
    try {
      const saved = localStorage.getItem(AGENDA_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [isEditingAgenda, setIsEditingAgenda] = useState(false);
  const [agendaSaveStatus, setAgendaSaveStatus] = useState('');
  const [agendaDraft, setAgendaDraft] = useState({
    lessonTitle: '',
    classwork: '',
    homework: '',
    notes: '',
  });

  // Redirect to login page if not signed in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setIsAuthenticated(true);
      } else {
        setIsAuthenticated(false);
        navigate('/', { replace: true });
      }
      setAuthChecking(false);
    });

    return () => unsubscribe();
  }, [navigate]);

  // Exact confirmed class list and student headcounts (201B updated to 9)
  const classCountsByCode = {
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

  // Unified directory matching exact login emails to assigned IDs and roles
  const userEmail = (username || '').trim().toLowerCase();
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

    // Class 201B Students (exact login emails mapped from legacy Class 201)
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

  // Auto-generate class teachers, teacher assistants, and students based on exact headcounts
  const userDirectory = (() => {
    const dir = { ...baseDirectory };

    Object.entries(classCountsByCode).forEach(([cls, count]) => {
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

  // Also check Firebase currentUser email if page was refreshed
  const activeAuthEmail = (auth.currentUser?.email || userEmail).trim().toLowerCase();
  const matchedUser = userDirectory[activeAuthEmail];
  const resolvedRole = matchedUser?.role || role || 'Guest';
  const rawResolvedId = userId || matchedUser?.id || 'BV-USR-01';
  // Automatically convert any legacy BV201- ID into BV201B-
  const resolvedId = rawResolvedId
    .replace(/^BV201-/, 'BV201B-')
    .replace(/^BV-TCH-201$/, 'BV-TCH-201B')
    .replace(/^BV-TA-201$/, 'BV-TA-201B');

  const isTeacher = resolvedRole === 'Teacher';
  const isTA = resolvedRole === 'Teacher Assistant' || resolvedRole === 'Teaching Assistant';
  const isAdmin = resolvedRole === 'Admin';

  // Only Teachers and Admins can view and edit attendance records
  const canViewAttendance = isTeacher || isAdmin;
  const canEditAttendance = isTeacher || isAdmin;
  const canEditPlanner = isTeacher || isTA || isAdmin;

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Error signing out:', error);
    }
    navigate('/');
  };

  const classLevels = [
    'Class 100',
    'Class 101',
    'Class 101A',
    'Class 102',
    'Class 103',
    'Class 201A',
    'Class 201B',
    'Class 202',
    'Class 203',
    'Class 301',
    'Class 302',
    'Gujarati',
  ];

  const classCounts = {
    'Class 100': 1,
    'Class 101': 7,
    'Class 101A': 5,
    'Class 102': 6,
    'Class 103': 9,
    'Class 201A': 6,
    'Class 201B': 9,
    'Class 202': 9,
    'Class 203': 5,
    'Class 301': 4,
    'Class 302': 7,
    'Gujarati': 1,
  };

  const extracurricularList = [
    { title: 'Festivals', hindi: 'त्योहार' },
    { title: 'SAC', hindi: 'एसएसी' },
    { title: 'Annual Function', hindi: 'वार्षिक समारोह' },
  ];

  const resourcesList = [
    { title: 'Prayers', hindi: 'प्रार्थनाएँ' },
    { title: 'Spelling Bee', hindi: 'वर्तनी प्रतियोगिता' },
    { title: 'Sample Exam', hindi: 'नमूना परीक्षा' },
    { title: 'Study Links', hindi: 'अध्ययन लिंक' },
  ];

  // Full Calendar Month Configurations
  const fullCalendarMonths = [
    {
      name: 'August 2026',
      hindiName: 'अगस्त २०२६',
      year: 2026,
      totalDays: 31,
      startDay: 6,
      events: {
        9: { title: '@NHS', type: 'in-person' },
        23: { title: '@NHS', type: 'in-person' },
        30: { title: 'SAC @NHS', type: 'special' },
      },
    },
    {
      name: 'September 2026',
      hindiName: 'सितंबर २०२६',
      year: 2026,
      totalDays: 30,
      startDay: 2,
      events: {
        13: { title: 'Picnic @Jones Bridge Park', type: 'special' },
        20: { title: 'Online (ऑनलाइन)', type: 'online' },
        27: { title: '@NHS', type: 'in-person' },
      },
    },
    {
      name: 'October 2026',
      hindiName: 'अक्टूबर २०२६',
      year: 2026,
      totalDays: 31,
      startDay: 4,
      events: {
        4: { title: '@NHS', type: 'in-person' },
        18: { title: '@NHS', type: 'in-person' },
        25: { title: 'Online (ऑनलाइन)', type: 'online' },
      },
    },
    {
      name: 'November 2026',
      hindiName: 'नवंबर २०२६',
      year: 2026,
      totalDays: 30,
      startDay: 0,
      events: {
        1: { title: 'Diwali @Global Mall', type: 'special' },
        15: { title: '@NHS', type: 'in-person' },
        29: { title: 'Oral @NHS', type: 'exam' },
      },
    },
    {
      name: 'December 2026',
      hindiName: 'दिसंबर २०२६',
      year: 2026,
      totalDays: 31,
      startDay: 2,
      events: {
        6: { title: 'Exam @NHS', type: 'exam' },
      },
    },
    {
      name: 'January 2027',
      hindiName: 'जनवरी २०२७',
      year: 2027,
      totalDays: 31,
      startDay: 5,
      events: {
        10: { title: '@NHS', type: 'in-person' },
        17: { title: 'Online (ऑनलाइन)', type: 'online' },
        24: { title: '@NHS', type: 'in-person' },
      },
    },
    {
      name: 'February 2027',
      hindiName: 'फ़रवरी २०२७',
      year: 2027,
      totalDays: 28,
      startDay: 1,
      events: {
        7: { title: '@NHS', type: 'in-person' },
        21: { title: '@NHS', type: 'in-person' },
        28: { title: 'Rehearsal-TBD', type: 'special' },
      },
    },
    {
      name: 'March 2027',
      hindiName: 'मार्च २०२७',
      year: 2027,
      totalDays: 31,
      startDay: 1,
      events: {
        7: { title: '@NHS', type: 'in-person' },
        14: { title: 'Annual function - TBD', type: 'special' },
        21: { title: '@NHS', type: 'in-person' },
      },
    },
    {
      name: 'April 2027',
      hindiName: 'अप्रैल २०२७',
      year: 2027,
      totalDays: 30,
      startDay: 4,
      events: {
        11: { title: '@NHS', type: 'in-person' },
        18: { title: 'Online (ऑनलाइन)', type: 'online' },
        25: { title: 'Oral @NHS', type: 'exam' },
      },
    },
    {
      name: 'May 2027',
      hindiName: 'मई २०२७',
      year: 2027,
      totalDays: 31,
      startDay: 6,
      events: {
        2: { title: 'Exam @NHS', type: 'exam' },
        9: { title: 'Gurudakshina-TBD', type: 'special' },
      },
    },
  ];

  // All Academic Dates (Past Recorded + Future Class Dates)
  const attendanceDates = [
    { date: '8/23/2026', hindiDate: '२३ अगस्त २०२६' },
    { date: '9/13/2026', hindiDate: '१३ सितंबर २०२६' },
    { date: '9/27/2026', hindiDate: '२७ सितंबर २०२६' },
    { date: '10/4/2026', hindiDate: '४ अक्टूबर २०२६' },
    { date: '10/18/2026', hindiDate: '१८ अक्टूबर २०२६' },
    { date: '10/25/2026', hindiDate: '२५ अक्टूबर २०२६' },
    { date: '11/1/2026', hindiDate: '१ नवंबर २०२६' },
    { date: '11/15/2026', hindiDate: '१५ नवंबर २०२६' },
    { date: '11/29/2026', hindiDate: '२९ नवंबर २०२६' },
    { date: '12/6/2026', hindiDate: '६ दिसंबर २०२६' },
    { date: '1/10/2027', hindiDate: '१० जनवरी २०२७' },
    { date: '1/17/2027', hindiDate: '१७ जनवरी २०२७' },
    { date: '1/24/2027', hindiDate: '२४ जनवरी २०२७' },
    { date: '2/7/2027', hindiDate: '७ फ़रवरी २०२७' },
    { date: '2/21/2027', hindiDate: '२१ फ़रवरी २०२७' },
    { date: '2/28/2027', hindiDate: '२८ फ़रवरी २०२७' },
    { date: '3/7/2027', hindiDate: '७ मार्च २०२७' },
    { date: '3/14/2027', hindiDate: '१४ मार्च २०२७' },
    { date: '3/21/2027', hindiDate: '२१ मार्च २०२७' },
    { date: '4/11/2027', hindiDate: '११ अप्रैल २०२७' },
    { date: '4/18/2027', hindiDate: '१८ अप्रैल २०२७' },
    { date: '4/25/2027', hindiDate: '२५ अप्रैल २०२७' },
    { date: '5/2/2027', hindiDate: '२ मई २०२७' },
    { date: '5/9/2027', hindiDate: '९ मई २०२७' },
  ];

  // Build rosters with exact confirmed headcounts per class (9 named students in Class 201B)
  const classRosters = (() => {
    const rosters = {
      'Class 201B': [
        { id: 'BV201B-01', email: 'ashpal.s@balvihar.org', name: 'Ashpal Sharma', isPlaceholder: false },
        { id: 'BV201B-02', email: 'krishna.s@balvihar.org', name: 'Krishna Singh', isPlaceholder: false },
        { id: 'BV201B-03', email: 'vani.g@balvihar.org', name: 'Vani Gaur', isPlaceholder: false },
        { id: 'BV201B-04', email: 'prathmesh.a@balvihar.org', name: 'Prathmesh Agrawal', isPlaceholder: false },
        { id: 'BV201B-05', email: 'aarnik.r@balvihar.org', name: 'Aarnik Rai', isPlaceholder: false },
        { id: 'BV201B-06', email: 'anaisha.k@balvihar.org', name: 'Anaisha Kumar', isPlaceholder: false },
        { id: 'BV201B-07', email: 'avani.b@balvihar.org', name: 'Avani Batchu', isPlaceholder: false },
        { id: 'BV201B-08', email: 'shaurya.b@balvihar.org', name: 'Shaurya Baranwal', isPlaceholder: false },
        { id: 'BV201B-09', email: 'anaya.t@balvihar.org', name: 'Anaya Tiwari', isPlaceholder: false },
      ],
    };

    classLevels.forEach((cls) => {
      if (cls === 'Class 201B') return;
      const classKey = cls.replace('Class ', '');
      const count = classCounts[cls] || 0;

      rosters[cls] = Array.from({ length: count }, (_, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        const studentId = `BV${classKey.toUpperCase()}-${num}`;
        return {
          id: studentId,
          email: `bv-${classKey.toLowerCase()}-${num}@balvihar.org`,
          name: `Student ${num} (Unassigned)`,
          isPlaceholder: true,
        };
      });
    });

    return rosters;
  })();

  const buildInitialRecord = (pastOverrides = {}) => {
    return {
      '8/23/2026': false,
      '9/13/2026': false,
      '9/27/2026': false,
      '10/4/2026': false,
      '10/18/2026': false,
      '10/25/2026': false,
      '11/1/2026': false,
      '11/15/2026': false,
      '11/29/2026': false,
      '12/6/2026': false,
      '1/10/2027': false,
      '1/17/2027': false,
      '1/24/2027': false,
      '2/7/2027': false,
      '2/21/2027': false,
      '2/28/2027': false,
      '3/7/2027': false,
      '3/14/2027': false,
      '3/21/2027': false,
      '4/11/2027': false,
      '4/18/2027': false,
      '4/25/2027': false,
      '5/2/2027': false,
      '5/9/2027': false,
      ...pastOverrides,
    };
  };

  const getDefaultAttendanceState = () => {
    const class201Defaults = {
      '8/23/2026': true,
      '9/13/2026': true,
      '9/27/2026': true,
      '10/18/2026': true,
    };

    const initial = {};

    Object.entries(classRosters).forEach(([cls, students]) => {
      if (cls === 'Class 201B') return;
      students.forEach((s) => {
        initial[s.id] = buildInitialRecord();
      });
    });

    // Apply existing Class 201 attendance defaults directly to Class 201B
    initial['BV201B-01'] = buildInitialRecord(class201Defaults);
    initial['BV201B-02'] = buildInitialRecord(class201Defaults);
    initial['BV201B-03'] = buildInitialRecord(class201Defaults);
    initial['BV201B-04'] = buildInitialRecord(class201Defaults);
    initial['BV201B-05'] = buildInitialRecord(class201Defaults);
    initial['BV201B-06'] = buildInitialRecord({ ...class201Defaults, '10/18/2026': false });
    initial['BV201B-07'] = buildInitialRecord({
      ...class201Defaults,
      '9/13/2026': false,
      '9/27/2026': false,
      '10/18/2026': false,
    });
    initial['BV201B-08'] = buildInitialRecord(class201Defaults);
    initial['BV201B-09'] = buildInitialRecord(class201Defaults);

    return initial;
  };

  // Load saved attendance from localStorage on initial render (with automatic 201 -> 201B mapping)
  const [attendanceRecords, setAttendanceRecords] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return mapLegacy201To201B({ ...getDefaultAttendanceState(), ...JSON.parse(saved) });
      }
    } catch (err) {
      console.error('Error reading saved attendance from localStorage:', err);
    }
    return getDefaultAttendanceState();
  });

  // Subscribe to Firebase Realtime Database for live site-wide sync (Attendance + Class Agendas)
  useEffect(() => {
    if (!rtdb || !isAuthenticated) return;

    let unsubAttendance = () => {};
    if (canViewAttendance) {
      const attendanceRef = ref(rtdb, 'schoolData/attendanceRecords');
      unsubAttendance = onValue(
        attendanceRef,
        (snapshot) => {
          const cloudData = snapshot.val();
          if (cloudData) {
            setAttendanceRecords((prev) => {
              const merged = mapLegacy201To201B({ ...prev, ...cloudData });
              localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
              return merged;
            });
          }
        },
        (error) => {
          console.warn('Attendance Realtime DB sync unavailable:', error.message);
        }
      );
    }

    const agendasRef = ref(rtdb, 'schoolData/classAgendas');
    const unsubAgendas = onValue(
      agendasRef,
      (snapshot) => {
        const cloudAgendas = snapshot.val();
        if (cloudAgendas) {
          setCustomAgendas(cloudAgendas);
          localStorage.setItem(AGENDA_STORAGE_KEY, JSON.stringify(cloudAgendas));
        }
      },
      (error) => {
        console.warn('Agendas Realtime DB sync unavailable:', error.message);
      }
    );

    return () => {
      unsubAttendance();
      unsubAgendas();
    };
  }, [isAuthenticated, canViewAttendance]);

  // Save attendance changes immediately to localStorage + Realtime Database
  const handleCheckboxToggle = async (studentId, date) => {
    if (!canEditAttendance) return;

    setSaveStatus('Saving...');

    const updatedRecords = {
      ...attendanceRecords,
      [studentId]: {
        ...attendanceRecords[studentId],
        [date]: !attendanceRecords[studentId]?.[date],
      },
    };

    setAttendanceRecords(updatedRecords);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedRecords));
    } catch (err) {
      console.error('Failed to save to localStorage:', err);
    }

    try {
      if (rtdb) {
        const attendanceRef = ref(rtdb, 'schoolData/attendanceRecords');
        await set(attendanceRef, updatedRecords);
      }
      setSaveStatus('Saved ✓');
    } catch (err) {
      console.warn('Saved locally (Realtime DB write skipped):', err.message);
      setSaveStatus('Saved locally ✓');
    }
  };

  // Shared class agenda dates matching every date on the 2026–2027 calendar
  const classAgendaDates = [
    { id: 'aug-09', label: 'August 9, 2026', hindiLabel: '९ अगस्त २०२६' },
    {
      id: 'aug-23',
      label: 'August 23, 2026',
      hindiLabel: '२३ अगस्त २०२६',
      content: (
        <div className="date-content-panel">
          <h3 className="hindi-title">बालविहार कक्षा २०१ — २३ अगस्त २०२६</h3>
          <p className="lesson-badge">पाठ २ “मैं संयुक्त शब्द हूँ” और पाठ ३ “भाषा के झरोखे से”</p>

          <div className="work-block classwork-block">
            <h4>Class Work (कक्षा कार्य) — Page 20</h4>
            <ul>
              <li>Underline संयुक्त शब्द in Indian national anthem and circle the names of the state in anthem.</li>
              <li>Google the English meaning of underlined words from the list Page 22.</li>
              <li><strong>Due Date:</strong> 25th Aug till 11:00 PM</li>
            </ul>
          </div>

          <div className="work-block homework-block">
            <h4>Homework (गृहकार्य)</h4>
            <ol>
              <li>Reading log: page 16 (Due on Aug 29th)</li>
              <li>Reading log: page 22 (Due on Sep 12th)</li>
            </ol>
          </div>
        </div>
      ),
    },
    {
      id: 'aug-30',
      label: 'August 30, 2026',
      hindiLabel: '३० अगस्त २०२६',
      content: (
        <div className="date-content-panel">
          <h3 className="hindi-title">Classes 201-202 — ३० अगस्त २०२६</h3>
          <div className="info-box">
            <p>
              The SAC show <strong>"Rhythms Of India"</strong> is a dance performance based on the Kathak dance form. There are 6 artists who perform on a variety of songs - devotional, folk and Bollywood classics. Students will watch the show and answer some questions about what they saw. Parents are encouraged to take pictures and help children answer questions, especially parents of young children.
            </p>
            <p style={{ marginTop: '10px' }}>
              Students should bring their Balvihar bookbags. A copy of this activity and/or a QR code will be posted at the registration/check-in desk outside the auditorium. Parents should take a picture of the activity or access through the QR code. The questions are shared here as well.
            </p>
          </div>

          <div className="work-block questions-block">
            <h4>Questions (प्रश्न):</h4>
            <ol>
              <li>
                Write 2 paragraphs about the show (7-10 sentences) in Hindi for the Balvihar National Newsletter. You may include the titles of the songs you heard, the description of costumes, and your thoughts on the performances.
              </li>
              <li>
                Have you attended any show/concert at school or outside? How was this show similar and/or different from what you have seen before?
              </li>
              <li>
                What is the objective of this show and the Support A Child initiative?
              </li>
            </ol>
          </div>
        </div>
      ),
    },
    {
      id: 'sep-13',
      label: 'September 13, 2026',
      hindiLabel: '१३ सितंबर २०२६',
      content: (
        <div className="date-content-panel">
          <h3 className="hindi-title">कक्षा २०१ — १३ सितंबर २०२६</h3>
          <div className="notice-banner">
            <p>📲 <strong>Homework is in WhatsApp (गृहकार्य व्हाट्सएप पर साझा किया गया है)</strong></p>
          </div>
        </div>
      ),
    },
    {
      id: 'sep-20',
      label: 'September 20, 2026',
      hindiLabel: '२० सितंबर २०२६',
      content: (
        <div className="date-content-panel">
          <h3 className="hindi-title">कक्षा २०१ — २० सितंबर २०२६</h3>
          <div className="asynch-tag">Asynchronous Class (अतुल्यकालिक कक्षा)</div>
          <p style={{ margin: '10px 0' }}>
            Namaste, this week (Sept 20th) is our asynchronous class.
          </p>
          <p className="lesson-badge">Lessons 10 and 11 “क्रियाओं की व्यायामशाला“ और “सूर्य नमस्कार और क्रियाएँ“</p>
          <p>Read and understand these lessons, then do:</p>

          <div className="work-block classwork-block">
            <h4>Class Work (कक्षा कार्य)</h4>
            <ul>
              <li>Pages 67, 69, 73 &amp; 74</li>
              <li><strong>Due:</strong> Sunday Sept 20 @ 11:30 PM</li>
            </ul>
          </div>

          <div className="work-block homework-block">
            <h4>Home Work (गृहकार्य) — Due Sept 27th in class:</h4>
            <ol>
              <li>Remember the 12 names of सूर्यदेव from page 70.</li>
              <li>Reading log: page 71.</li>
              <li>Page 75 according to the instructions.</li>
            </ol>
          </div>

          <div className="warning-note">
            ⚠️ <strong>Note:</strong> Some kids didn't complete their past homework. Please make sure that is also due on Sept 27th, no excuses. Thanks 🙏
          </div>
        </div>
      ),
    },
    {
      id: 'sep-27',
      label: 'September 27, 2026',
      hindiLabel: '२७ सितंबर २०२६',
      content: (
        <div className="date-content-panel">
          <h3 className="hindi-title">कक्षा २०१ — २७ सितंबर २०२६</h3>
          <p className="lesson-badge">Lesson 9 “थाली में इंद्रधनुष”</p>

          <div className="work-block classwork-block">
            <h4>Class Works — Due Sept 28th Monday 11:00 PM</h4>
            <ol>
              <li>Do vibhakti for dictation words.</li>
              <li>From page 61, make complete sentences using words below:<br />
                <em>उदाहरण: मुझे फल खाना पसंद है ।</em>
              </li>
            </ol>
          </div>

          <div className="work-block homework-block">
            <h4>Homework — Due next class Oct 4th</h4>
            <ol>
              <li>Page 63 (Note: For Q3 &amp; Q4 take reference from page 61 &amp; 62).</li>
              <li>Page 60: Do again "Match Oblique" in your notebook.</li>
            </ol>
          </div>

          <div className="work-block special-block">
            <h4>📖 Book Report (in Hindi) for this Semester — Due Nov 15th</h4>
            <p><strong>Lesson 16:</strong> “हिमाद्रि तुंग शृंग से” (Page 112)</p>
            <p>Q2 &amp; Q3 will be part of the book report. No need to learn the poem, just write &amp; read 4 lines from your book report. Thanks!</p>
          </div>
        </div>
      ),
    },
    {
      id: 'oct-04',
      label: 'October 4, 2026',
      hindiLabel: '४ अक्टूबर २०२६',
      content: (
        <div className="date-content-panel">
          <h3 className="hindi-title">कक्षा २०१ — ४ अक्टूबर २०२६</h3>
          <p className="lesson-badge">Lesson 15 “फ़ोन पर बात”</p>

          <div className="work-block classwork-block">
            <h4>Class Work (कक्षा कार्य)</h4>
            <ul>
              <li>Page 104</li>
            </ul>
          </div>

          <div className="work-block homework-block">
            <h4>Homework (गृहकार्य)</h4>
            <ul>
              <li>Page 104: Learn the English meaning of the words.</li>
              <li>Read page 106 to understand.</li>
              <li>Page 109 homework.</li>
            </ul>
          </div>
        </div>
      ),
    },
    { id: 'oct-18', label: 'October 18, 2026', hindiLabel: '१८ अक्टूबर २०२६' },
    { id: 'oct-25', label: 'October 25, 2026', hindiLabel: '२५ अक्टूबर २०२६' },
    { id: 'nov-01', label: 'November 1, 2026', hindiLabel: '१ नवंबर २०२६' },
    { id: 'nov-15', label: 'November 15, 2026', hindiLabel: '१५ नवंबर २०२६' },
    { id: 'nov-29', label: 'November 29, 2026', hindiLabel: '२९ नवंबर २०२६' },
    { id: 'dec-06', label: 'December 6, 2026', hindiLabel: '६ दिसंबर २०२६' },
    { id: 'jan-10', label: 'January 10, 2027', hindiLabel: '१० जनवरी २०२७' },
    { id: 'jan-17', label: 'January 17, 2027', hindiLabel: '१७ जनवरी २०२७' },
    { id: 'jan-24', label: 'January 24, 2027', hindiLabel: '२४ जनवरी २०२७' },
    { id: 'feb-07', label: 'February 7, 2027', hindiLabel: '७ फ़रवरी २०२७' },
    { id: 'feb-21', label: 'February 21, 2027', hindiLabel: '२१ फ़रवरी २०२७' },
    { id: 'feb-28', label: 'February 28, 2027', hindiLabel: '२८ फ़रवरी २०२७' },
    { id: 'mar-07', label: 'March 7, 2027', hindiLabel: '७ मार्च २०२७' },
    { id: 'mar-14', label: 'March 14, 2027', hindiLabel: '१४ मार्च २०२७' },
    { id: 'mar-21', label: 'March 21, 2027', hindiLabel: '२१ मार्च २०२७' },
    { id: 'apr-11', label: 'April 11, 2027', hindiLabel: '११ अप्रैल २०२७' },
    { id: 'apr-18', label: 'April 18, 2027', hindiLabel: '१८ अप्रैल २०२७' },
    { id: 'apr-25', label: 'April 25, 2027', hindiLabel: '२५ अप्रैल २०२७' },
    { id: 'may-02', label: 'May 2, 2027', hindiLabel: '२ मई २०२७' },
    { id: 'may-09', label: 'May 9, 2027', hindiLabel: '९ मई २०२७' },
  ];

  // Complete Balvihar Hindi Prayers (from official Balvihar Hindi Prayers.pdf)
  const prayerEntries = [
    {
      badge: '1. आरंभिक ओंकार जाप (Opening Chant)',
      verse: 'ॐ  ॐ  ॐ',
      transliteration: 'Please chant 3 times — ॐ (Aum)',
      centered: true,
      meaning: 'Begin assembly prayers by chanting Aum three times calmly.',
    },
    {
      badge: '2. गणेश वन्दना (Prayer to Ganesh)',
      verse: 'वक्र तुंड महाकाय, सूर्यकोटि समप्रभ |\nनिर्विघ्नं कुरुमे देव, सर्व कार्येषु सर्वदा ||',
      transliteration:
        'Vakra-tunda mahākāya soorya koti sama prabha;\nNir-vighnam kuru me deva sarva kāryeshu sarvadā.',
      meaning:
        'I pray Lord Ganesha with big-body and curved trunk, whose glory equals that of million suns, let all my undertakings be always successful without any obstacles.',
    },
    {
      badge: '3. गुरु प्रार्थना (Prayer to Teacher)',
      verse: 'गुरुर ब्रम्हा गुरुर्विष्णुः, गुरुर्देवो महेश्वरः ।\nगुरुः साक्षात् परब्रम्ह, तस्मै श्री गुरवे नमः ||',
      transliteration:
        'Gurur Brahmaa Gurur Vishnu, Gurur Devo Maheshvarah;\nGurur Sakshaat Parabrahma, Tasmai Shri Gurave Namah.',
      meaning:
        'The Guru is Brahma (the creator within Hindu Trinity); the Guru is Vishnu (the preserver); the Guru is Shiva (the final dissolver of the universe); the Guru alone is the Supreme Brahman, The Absolute. To Him, the great Guru, I offer my salutation.',
    },
    {
      badge: '4. ईश्वर प्रार्थना (Prayer to God)',
      verse: 'त्वमेव माता च पिता त्वमेव, त्वमेव बंधुश्च सखा त्वमेव |\nत्वमेव विद्या द्रविणं त्वमेव, त्वमेव सर्व मम देव देव ||',
      transliteration:
        'Twameva mātāsh-cha pitā twameva, twmeva bandhush-cha sakhā twameva\ntwameva vidyā dravinam twameva, twameva sarvam mam deva deva.',
      meaning:
        'You are the father, you are the mother, you are the relative and you are the friend. You are one who gives all the knowledge. For me you are everything, supreme divinity - giver of everything that sustains and illuminates life.',
    },
    {
      badge: '5. सरस्वती प्रार्थना (Prayer to Saraswati, Goddess of Learning)',
      verse: 'सरस्वती नमस्तुभ्यं, वरदे कामरूपिणीं ।\nविद्या रम्भं करिष्यामि, सिद्धिर्भवतु मे सदा ॥',
      transliteration:
        'Saraswati Namastubhayam Varde Kaamroopini,\nVidhyaaarambham Karishyaami Sidhirbhavatu May Sadaa',
      meaning:
        'Oh! Goddess Saraswati, my humble prostrations unto thee, who is the fulfiller of all wishes. I start my studies with thy worship and always pray for success.',
    },
    {
      badge: '6. गायत्री मन्त्र (Gayatri Mantra)',
      verse: 'ॐ भूर्भुवः स्वः तत् सवितुर्वरेण्यं |\nभर्गो देवस्य धीमहि | धियो यो नः प्रचोदयात् ||',
      transliteration:
        'Om bhūr bhuvaḥ svaḥ, tat savitur varenyam |\nbhargo devasya dhīmahi dhiyo, yo naḥ prachodayat ||',
      meaning:
        'O God, Thou art the giver of life, the remover of pain and sorrow, the bestower of happiness; O Creator of the Universe, may we receive Thy supreme, sin destroying light; may Thou guide our intellect in the right direction.',
    },
    {
      badge: '7. शान्ति पाठ (Peace Prayer)',
      verse: 'ॐ सहनाववतु, सह नौ भुनक्तु, सहवीर्यंकरवावहै ।\nतेजस्विनावधीतमस्तु, मा विद्विषावहै ||\n|| ॐ शांतिः शांतिः शांतिः ||',
      transliteration:
        'Om sahanaa-vavatu saha nau bhunaktu saha veeryam karavaa-vahai |\nTejasvi naava-dheetam-astu maa vidvishaa-vahai ||\nOm Shaantih Shaantih Shaantih ||',
      meaning: '',
    },
    {
      badge: '8. वन्दे मातरम् (Vande Mataram)',
      verse:
        'वन्दे मातरम् सुजलां सुफलां मलयजशीतलाम्\nसस्य श्यामलां मातरम् |\nशुभ्र ज्योत्स्ना पुलकित यामिनीम्\nफुल्ल कुसुमित द्रुमदलशोभिनीम्,\nसुहासिनीं सुमधुर भाषिणीम्\nसुखदां वरदां मातरम् ||',
      transliteration:
        'Vande maataraM\nsujalaaM suphalaaM malayaja shiitalaaM\nSasyashyaamalaaM maataram ||\nShubhrajyotsnaa pulakitayaaminiiM\npullakusumita drumadala shobhiniiM\nsuhaasiniiM sumadhura bhaashhiNiiM\nsukhadaaM varadaaM maataraM ||',
      meaning:
        "Translation by Shree Aurobindo:\nMother, I bow to thee! Rich with thy hurrying streams, bright with orchard gleams, Cool with thy winds of delight, Dark fields waving Mother of might, Mother free.\nGlory of moonlight dreams, Over thy branches and lordly streams, Clad in thy blossoming trees, Mother, giver of ease, Laughing low and sweet! Mother I kiss thy feet, Speaker sweet and low! Mother, to thee I bow.",
    },
    {
      badge: '9. गीत (Balvihar Geet)',
      verse:
        'ईश हमें देता है सबकुछ हम भी तो कुछ देना सीखें\n\nसूरज हमें रोशनी देता हवा नया जीवन देती है, भूख मिटाने को हम सब की धरती पर होती खेती है\nऔरों का भी हित हो जिसमे हम ऐसा कुछ करना सीखें ॥१॥\n\nगरमी की तपती दुपहर में, पेड़ सदा देते हैं छाया, सुमन सुगन्ध सदा देते हैं, हम सबको फूलों की माला\nत्यागी तरुओं के जीवन से, हम परहित कुछ करना सीखें ॥२॥\n\nजो अनपढ़ हैं उन्हें पढ़ायें, जो चुप हैं उनको वाणी दें, पिछड़ गये जो उन्हें बढ़ायें, समरसता का भाव जगा दें\nहम मेहनत के दीप जलाकर, नया उजाला करना सीखें ॥३॥\n\nईश हमें देता है सबकुछ हम भी तो कुछ देना सीखें',
      transliteration:
        'iiśa hame detā hai sabakucha hama bhī to kucha denā sīkheN\nsūraja hame rośanī detā havā nayā jīvana detī hai\nbhūkha mit āne ko hama saba kī dharatī para hotī khetī hai\nauromkā bhī hita ho jisame hama aisā kucha karanā sīkhe ||1||\ngaramī kī tapatī dupahara me peda sadā dete hai chāyā\nsumana sugandha sadā dete hai hama sabako phūlomkī mālā\ntyāgī taruoṁke jīvana se hama parahita kucha karanā sīkhe ||2||\njo anapadha hai unhe padhāye jo cupa hai unako vānī de\npichada gaye jo unhe badhāye samarasatā kā bhāva jagā de\nhama mehanata ke dīpa jalākara nayā ujālā karanā sīkhe ||3||',
      meaning:
        'Ishwar gives us everything; let us also learn to give something.\nSun gives us light, wind gives us new life, To extinguish our hunger, the earth gives us bountiful harvest. Let us learn from them and perform actions that will benefit others.\nIn the parched heat of the afternoon, the trees always give us shade. The fragrant flowers always give us sweet smelling garlands of flowers. Let us learn from the life of the ever-sacrificing trees, to work towards the welfare of everyone.\nLet us teach the un-lettered, let us give our voice to the silent, Let us encourage those who are left behind to come forward, Let us cultivate the feeling of equality in everyone, Let us light the lamp of hard work, and create a new light of awareness. Ishwar gives us everything; let us also learn to give to others.',
    },
    {
      badge: '10. American National Anthem',
      verse:
        "O! Say can you see by the dawn's early light\nWhat so proudly we hailed at the twilight's last gleaming?\nWhose broad stripes and bright stars through the perilous fight,\nO'er the ramparts we watched were so gallantly streaming.\nAnd the rockets' red glare, the bombs bursting in air,\nGave proof through the night that our flag was still there.\nO! Say does that star-spangled banner yet wave\nO'er the land of the free and the home of the brave?",
      transliteration: '',
      meaning: '',
    },
    {
      badge: '11. Indian National Anthem',
      verse:
        'जन गण मन अधिनायक जय हे\nभारत भाग्य विधाता\nपंजाब सिंध गुजरात मराठा\nद्राविड उत्कल वंग\nविंध्य हिमाचल यमुना गंगा\nउच्छल जलधि तरंग\nतव शुभ नामे जागे\nतव शुभ आशिष मागे\nगाहे तव जयगाथा\nजन गण मंगल दायक जय हे\nभारत भाग्य विधाता\nजय हे, जय हे, जय हे\nजय जय जय जय हे !',
      transliteration:
        'Jana gana mana adhināyaka jaya he\nBhārata bhāgya vidhātā\nPunjāba Sindha Gujarāta Marāṭhā\nDravida Utkala Vanga\nVindhya Himācala Yamunā Gangā\nUcchala jaladhi taranga\nTava śubha nāme jāge\nTava śubha āśişa māge\nGāhe tava jaya gāthā\nJana gana mangala dāyaka jaya he\nBhārata bhāgya vidhātā\nJaya he jaya he jaya he\nJaya jaya jaya jaya he',
      meaning: '',
    },
    {
      badge: '12. Closing Prayer (समापन प्रार्थना)',
      verse:
        'ॐ पूर्णमदः पूर्णमिदं पूर्णात्पूर्णमुदच्यते ।\nपूर्णस्य पूर्णमादाय पूर्णमेवावशिष्यते ॥\nॐ शान्तिः शान्तिः शान्तिः ॥',
      transliteration:
        'Om Puurnnam-Adah Puurnnam-Idam Puurnnaat-Puurnnam-Udacyate |\nPuurnnasya Puurnnam-Aadaaya Puurnnam-Eva-Avashissyate ||\nOm Shaantih Shaantih Shaantih ||',
      meaning:
        'Om, That (Outer World) is Purna (Full with Divine Consciousness); This (Inner World) is also Purna (Full with Divine Consciousness); From Purna is manifested Purna (From the Fullness of Divine Consciousness the World is manifested), Taking Purna from Purna, Purna indeed remains (Because Divine Consciousness is Non-Dual and Infinite), Om, Peace, Peace, Peace.',
    },
  ];

  // Major Hindu Festivals (2026–2027 School Year)
  const festivalsData = [
    {
      name: 'Raksha Bandhan (रक्षा बंधन)',
      date: 'Aug 28, 2026 • Aug 16, 2027',
      description: 'Celebrates the bond of protection, love, and mutual care between siblings, traditionally marked by tying a rakhi.',
    },
    {
      name: 'Krishna Janmashtami (कृष्ण जन्माष्टमी)',
      date: 'Sep 4, 2026 • Aug 25, 2027',
      description: 'Celebrates the birth of Lord Krishna with fasting, devotional singing, dramatic reenactments, and midnight worship.',
    },
    {
      name: 'Ganesh Chaturthi (गणेश चतुर्थी)',
      date: 'Sep 14, 2026 • Sep 3, 2027',
      description: 'Honors the birth of Lord Ganesha, the remover of obstacles and patron of wisdom and new beginnings.',
    },
    {
      name: 'Sharad Navaratri (शारदीय नवरात्रि)',
      date: 'Oct 11–19, 2026 • Sep 30–Oct 8, 2027',
      description: 'A nine-night festival honoring the Divine Feminine in the forms of Durga, Lakshmi, and Saraswati.',
    },
    {
      name: 'Vijayadashami / Dussehra (दशहरा)',
      date: 'Oct 20, 2026 • Oct 9, 2027',
      description: "Celebrates the victory of good over evil, associated with Lord Rama's victory over Ravana and Goddess Durga's victory over Mahishasura.",
    },
    {
      name: 'Diwali / Deepavali (दीपावली)',
      date: 'Nov 8, 2026 • Oct 28–29, 2027',
      description: 'The Festival of Lights, marked by prayer, oil lamps (diyas), sweets, family gatherings, and the triumph of light over darkness.',
    },
    {
      name: 'Makar Sankranti / Pongal (मकर संक्रांति)',
      date: 'Jan 14, 2027',
      description: "A joyful harvest festival marking the sun's northward transit into Capricorn, celebrated with kite flying, sweets, and thanksgiving.",
    },
    {
      name: 'Vasant Panchami (वसंत पंचमी)',
      date: 'Feb 11, 2027',
      description: 'Welcomes spring and honors Goddess Saraswati, the deity of knowledge, learning, music, and the arts.',
    },
    {
      name: 'Maha Shivaratri (महा शिवरात्रि)',
      date: 'Mar 6, 2027',
      description: 'A major night of devotion to Lord Shiva, often observed with fasting, prayer, meditation, and night-long vigils.',
    },
    {
      name: 'Holi (होली)',
      date: 'Mar 22, 2027 (Holika Dahan: Mar 21)',
      description: 'The Festival of Colors, celebrating spring, renewal, community, and the triumph of good over evil.',
    },
    {
      name: 'Ugadi / Gudi Padwa (उगादी / गुड़ी पड़वा)',
      date: 'Apr 7, 2027',
      description: 'Traditional Lunar New Year celebrations observed in several Indian states, marking the beginning of Chaitra Navratri.',
    },
    {
      name: 'Vaisakhi / Baisakhi (बैसाखी)',
      date: 'Apr 14, 2027',
      description: 'A spring harvest festival and solar New Year observance celebrated widely in both Hindu and Sikh traditions.',
    },
    {
      name: 'Ram Navami (राम नवमी)',
      date: 'Apr 14, 2027',
      description: 'Celebrates the birth of Lord Rama, the seventh avatar of Vishnu and central figure of the Ramayana.',
    },
    {
      name: 'Guru Purnima (गुरु पूर्णिमा)',
      date: 'Jul 18, 2027',
      description: 'A day dedicated to honoring and expressing gratitude to spiritual teachers, gurus, and mentors.',
    },
  ];

  // Contact directory from school administration
  const contactDirectory = [
    {
      name: 'Jayant Daftardar',
      position: 'Admin & Teacher',
      email: 'daftardarj@yahoo.com',
      phone: '(404) 200-8437',
    },
    {
      name: 'Smita Daftardar',
      position: 'Admin & Teacher',
      email: 'smita_daftardar@yahoo.com',
      phone: '(678) 308-1010',
    },
    {
      name: 'Manju Tiwari',
      position: 'Admin & Teacher',
      email: 'msrtiwari@gmail.com',
      phone: '(678) 576-8513',
    },
    {
      name: 'Devansh Singh',
      position: 'Website Creator, Architect, and Teacher Assistant',
      email: 'devanshs905@gmail.com',
      phone: '(470) 841-0477',
    },
  ];

  const handleItemClick = (parentTab, itemLabel) => {
    setActiveTab(parentTab);
    setSelectedSubItem(itemLabel);
    setIsEditingAgenda(false);
  };

  const activeDateData = classAgendaDates.find((d) => d.label === selectedDateTab) || classAgendaDates[0];
  const currentMonthData = fullCalendarMonths[calendarMonthIndex];
  const activeClassSelected = classLevels.includes(selectedSubItem) ? selectedSubItem : 'Class 201B';
  const activeRoster = classRosters[activeClassSelected] || [];

  // Custom saved planner entry for the currently selected class & date
  const classStorageKey = activeClassSelected.replace(/\s+/g, '_');
  const savedCustomEntry = customAgendas?.[classStorageKey]?.[activeDateData.id];

  const startEditingAgenda = () => {
    setAgendaDraft({
      lessonTitle: savedCustomEntry?.lessonTitle || '',
      classwork: savedCustomEntry?.classwork || '',
      homework: savedCustomEntry?.homework || '',
      notes: savedCustomEntry?.notes || '',
    });
    setAgendaSaveStatus('');
    setIsEditingAgenda(true);
  };

  const handleSaveAgenda = async (e) => {
    e.preventDefault();
    if (!canEditPlanner) return;

    setAgendaSaveStatus('Saving...');

    const newEntry = {
      lessonTitle: agendaDraft.lessonTitle.trim(),
      classwork: agendaDraft.classwork.trim(),
      homework: agendaDraft.homework.trim(),
      notes: agendaDraft.notes.trim(),
      updatedBy: resolvedId,
      updatedAt: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    };

    const updatedAllAgendas = {
      ...customAgendas,
      [classStorageKey]: {
        ...(customAgendas[classStorageKey] || {}),
        [activeDateData.id]: newEntry,
      },
    };

    setCustomAgendas(updatedAllAgendas);
    try {
      localStorage.setItem(AGENDA_STORAGE_KEY, JSON.stringify(updatedAllAgendas));
    } catch (err) {
      console.error('Failed to save agenda locally:', err);
    }

    try {
      if (rtdb) {
        const entryRef = ref(rtdb, `schoolData/classAgendas/${classStorageKey}/${activeDateData.id}`);
        await set(entryRef, newEntry);
      }
      setAgendaSaveStatus('Published ✓');
    } catch (err) {
      console.warn('Saved locally (Realtime DB write skipped):', err.message);
      setAgendaSaveStatus('Saved locally ✓');
    }

    setIsEditingAgenda(false);
  };

  // Helper to build the calendar grid
  const renderCalendarBoxes = () => {
    const boxes = [];
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weekdaysHindi = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];

    const headers = weekdays.map((day, idx) => (
      <div key={`header-${day}`} className="calendar-grid-header-box">
        <span className="cal-day-eng">{day}</span>
        <span className="cal-day-hin">({weekdaysHindi[idx]})</span>
      </div>
    ));

    for (let i = 0; i < currentMonthData.startDay; i++) {
      boxes.push(<div key={`pad-${i}`} className="calendar-day-box empty-day" />);
    }

    for (let day = 1; day <= currentMonthData.totalDays; day++) {
      const event = currentMonthData.events[day];
      boxes.push(
        <div
          key={`day-${day}`}
          className={`calendar-day-box ${event ? `has-event event-${event.type}` : ''}`}
        >
          <div className="day-box-header">
            <span className="day-number">{day}</span>
            {day === 1 && <span className="day-month-indicator">{currentMonthData.name.split(' ')[0]}</span>}
          </div>
          {event && (
            <div className={`event-badge-card type-${event.type}`}>
              <div className="event-badge-dot"></div>
              <div className="event-badge-label">{event.title}</div>
            </div>
          )}
        </div>
      );
    }

    return { headers, boxes };
  };

  const { headers, boxes } = renderCalendarBoxes();

  if (authChecking || !isAuthenticated) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', fontFamily: 'sans-serif' }}>
        Checking sign-in status...
      </div>
    );
  }

  return (
    <div className="portal-container">
      {/* Top Header */}
      <header className="portal-header">
        <div className="header-inner">
          <div className="brand-group">
            <img src={balviharLogo} alt="Balvihar Logo" className="portal-logo" />
            <img src={vhpaLogo} alt="VHPA Logo" className="portal-logo" />
            <div className="portal-titles">
              <h1>Balvihar Hindi School of Atlanta (अटलांटा बालविहार हिंदी विद्यालय)</h1>
              <p>VHPA Educational Program (विहिप शैक्षिक कार्यक्रम)</p>
            </div>
          </div>

          <div className="user-profile-bar">
            <div className="user-details">
              <span className="user-name">ID: {resolvedId}</span>
              <span className="user-role-badge">
                {isTeacher
                  ? 'Teacher (शिक्षक)'
                  : isTA
                  ? 'Teacher Assistant (सहायक शिक्षक)'
                  : isAdmin
                  ? 'Admin (व्यवस्थापक)'
                  : `${resolvedRole} (छात्र)`}
              </span>
            </div>
            <button onClick={handleLogout} className="portal-logout-btn">
              Log Out (लॉग आउट)
            </button>
          </div>
        </div>
      </header>

      {/* Main Brown Navigation Bar */}
      <nav className="portal-nav">
        <div className="nav-container">
          <div
            className={`nav-item ${activeTab === 'Home' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('Home');
              setSelectedSubItem('');
            }}
          >
            <span>Home (मुख्य पृष्ठ)</span>
          </div>

          <div className={`nav-item dropdown ${activeTab === 'Class' ? 'active' : ''}`}>
            <span>Class (कक्षा) ▾</span>
            <div className="dropdown-menu">
              {classLevels.map((lvl) => (
                <div
                  key={lvl}
                  className="dropdown-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleItemClick('Class', lvl);
                  }}
                >
                  {lvl === 'Gujarati' ? 'Gujarati (गुजराती)' : `${lvl} (कक्षा ${lvl.replace('Class ', '')})`}
                </div>
              ))}
            </div>
          </div>

          {canViewAttendance && (
            <div className={`nav-item dropdown ${activeTab === 'Attendance' ? 'active' : ''}`}>
              <span>Attendance (उपस्थिति) ▾</span>
              <div className="dropdown-menu">
                {classLevels.map((lvl) => (
                  <div
                    key={lvl}
                    className="dropdown-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleItemClick('Attendance', lvl);
                    }}
                  >
                    {lvl === 'Gujarati'
                      ? 'Gujarati (उपस्थिति गुजराती)'
                      : `${lvl} (उपस्थिति ${lvl.replace('Class ', '')})`}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={`nav-item dropdown ${activeTab === 'Extracurriculars' ? 'active' : ''}`}>
            <span>Extracurriculars (पाठ्येतर गतिविधियाँ) ▾</span>
            <div className="dropdown-menu">
              {extracurricularList.map((item) => (
                <div
                  key={item.title}
                  className="dropdown-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleItemClick('Extracurriculars', item.title);
                  }}
                >
                  {item.title} ({item.hindi})
                </div>
              ))}
            </div>
          </div>

          <div
            className={`nav-item ${activeTab === 'Calendar' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('Calendar');
              setSelectedSubItem('');
            }}
          >
            <span>Calendar (कैलेंडर)</span>
          </div>

          <div className={`nav-item dropdown ${activeTab === 'Resources' ? 'active' : ''}`}>
            <span>Resources (संसाधन) ▾</span>
            <div className="dropdown-menu">
              {resourcesList.map((item) => (
                <div
                  key={item.title}
                  className="dropdown-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleItemClick('Resources', item.title);
                  }}
                >
                  {item.title} ({item.hindi})
                </div>
              ))}
            </div>
          </div>

          <div
            className={`nav-item ${activeTab === 'Contact' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('Contact');
              setSelectedSubItem('');
            }}
          >
            <span>Contact (संपर्क करें)</span>
          </div>
        </div>
      </nav>

      {/* Main Body View */}
      <main className="portal-body">
        <div className="view-card">
          <div className="breadcrumbs">
            <span>Portal (पोर्टल)</span> / <span>{activeTab}</span>{' '}
            {selectedSubItem && <> / <span>{selectedSubItem}</span></>}
          </div>

          <h2 className="tab-header">
            {activeTab === 'Calendar'
              ? 'Balvihar Calendar 2026–2027 (वार्षिक कैलेंडर)'
              : activeTab === 'Attendance'
              ? `${activeClassSelected} Attendance (उपस्थिति ${activeClassSelected.replace('Class ', '')})`
              : activeTab === 'Class'
              ? `${activeClassSelected} Agenda (${activeClassSelected === 'Gujarati' ? 'गुजराती' : `कक्षा ${activeClassSelected.replace('Class ', '')}`} पाठ्यक्रम)`
              : activeTab === 'Extracurriculars' && selectedSubItem === 'Festivals'
              ? 'Major Hindu Festivals (प्रमुख हिंदू त्योहार)'
              : activeTab === 'Extracurriculars' && selectedSubItem === 'SAC'
              ? 'Support A Child — SAC (एसएसी)'
              : activeTab === 'Extracurriculars' && selectedSubItem === 'Annual Function'
              ? 'Annual Function (वार्षिक समारोह)'
              : activeTab === 'Resources' && selectedSubItem === 'Prayers'
              ? 'Balvihar Prayers (बालविहार प्रार्थना पुस्तिका)'
              : activeTab === 'Resources' && selectedSubItem === 'Spelling Bee'
              ? 'Spelling Bee Study Portal (वर्तनी प्रतियोगिता अध्ययन सामग्री)'
              : activeTab === 'Resources' && selectedSubItem === 'Sample Exam'
              ? 'Sample Exams & Model Papers (नमूना परीक्षा)'
              : activeTab === 'Resources' && selectedSubItem === 'Study Links'
              ? 'Helpful Study Links & Practice Games (अध्ययन लिंक एवं शब्दावली)'
              : activeTab === 'Contact'
              ? 'Contact Us (संपर्क करें)'
              : selectedSubItem || activeTab}
          </h2>

          <div className="tab-inner-content">
            {/* 1. STUDY LINKS, QUIZLET & BLOOKET SECTION */}
            {activeTab === 'Resources' && selectedSubItem === 'Study Links' ? (
              <div className="study-links-container">
                <div className="study-links-intro">
                  <p>
                    Explore external Hindi learning websites, stories, literature archives, Quizlet flashcard sets, and Blooket practice games.
                  </p>
                </div>

                {/* Class 103 Spelling Bee Practice Links */}
                <div className="links-category-section">
                  <h3 className="links-category-title">🐝 Class 103 Spelling Bee Practice (कक्षा १०३ वर्तनी प्रतियोगिता अभ्यास)</h3>
                  <div className="links-cards-grid">
                    <a
                      href="https://quizlet.com/1249184253/103-balvihar-spelling-bee-list-flash-cards/?i=2sru16&x=1jqt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card quizlet-card"
                    >
                      <div className="link-card-badge badge-quizlet">Quizlet Set • Class 103</div>
                      <h4>103 Balvihar Spelling Bee List</h4>
                      <p>Study all Class 103 Spelling Bee Hindi words and English meanings with flashcards and matching.</p>
                      <span className="link-action-text">Open in Quizlet ↗</span>
                    </a>

                    <a
                      href="https://dashboard.blooket.com/set/6b2440117be369295858bb40"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card quizlet-card"
                    >
                      <div className="link-card-badge badge-quizlet">Blooket Game • Class 103</div>
                      <h4>103 Spelling Bee Blooket</h4>
                      <p>Play fun interactive review games using the complete Class 103 Balvihar Spelling Bee word list.</p>
                      <span className="link-action-text">Open in Blooket ↗</span>
                    </a>
                  </div>
                </div>

                {/* General Hindi Learning Websites */}
                <div className="links-category-section">
                  <h3 className="links-category-title">🌐 Hindi Learning &amp; Literature Websites (हिंदी शिक्षण एवं साहित्य)</h3>
                  <div className="links-cards-grid">
                    <a
                      href="http://www.kidsone.in/hindi/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card"
                    >
                      <div className="link-card-badge badge-web">Interactive Learning</div>
                      <h4>Kidsone Hindi</h4>
                      <p>Interactive Hindi stories, rhymes, alphabet activities, and educational games for kids.</p>
                      <span className="link-action-text">Visit Kidsone ↗</span>
                    </a>

                    <a
                      href="http://www.cs.colostate.edu/~malaiya/hindiint.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card"
                    >
                      <div className="link-card-badge badge-lit">Literature Archive</div>
                      <h4>Hindi Literature</h4>
                      <p>Comprehensive collection of Hindi poetry, classic literature, and cultural reading resources.</p>
                      <span className="link-action-text">Explore Literature ↗</span>
                    </a>
                  </div>
                </div>

                {/* Class 201 Quizlet Flashcard Links */}
                <div className="links-category-section">
                  <h3 className="links-category-title">🃏 Class 201 Quizlet Vocabulary Flashcards (कक्षा २०१ शब्दावली)</h3>
                  <div className="links-cards-grid">
                    <a
                      href="https://quizlet.com/1205107167/hindi-lesson-1-vocabulary-flash-cards/?i=2sru16&x=1jqt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card quizlet-card"
                    >
                      <div className="link-card-badge badge-quizlet">Quizlet Set • Lesson 1</div>
                      <h4>201 Lesson 1 Vocabulary</h4>
                      <p>Practice flashcards, spelling, and matching games for Class 201 Lesson 1 vocabulary.</p>
                      <span className="link-action-text">Open in Quizlet ↗</span>
                    </a>

                    <a
                      href="https://quizlet.com/1205109062/hindi-lesson-2-vocabulary-flash-cards/?i=2sru16&x=1jqt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card quizlet-card"
                    >
                      <div className="link-card-badge badge-quizlet">Quizlet Set • Lesson 2</div>
                      <h4>201 Lesson 2 Vocabulary</h4>
                      <p>Practice flashcards, spelling, and matching games for Class 201 Lesson 2 vocabulary.</p>
                      <span className="link-action-text">Open in Quizlet ↗</span>
                    </a>

                    <a
                      href="https://quizlet.com/1205113741/hindi-lesson-3-vocabulary-flash-cards/?i=2sru16&x=1jqt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card quizlet-card"
                    >
                      <div className="link-card-badge badge-quizlet">Quizlet Set • Lesson 3</div>
                      <h4>201 Lesson 3 Vocabulary</h4>
                      <p>Practice flashcards, spelling, and matching games for Class 201 Lesson 3 vocabulary.</p>
                      <span className="link-action-text">Open in Quizlet ↗</span>
                    </a>
                  </div>
                </div>
              </div>
            ) : activeTab === 'Resources' && selectedSubItem === 'Sample Exam' ? (
              /* 2. SAMPLE EXAM SECTION */
              <div className="sample-exam-container">
                <div className="exam-intro-banner">
                  <p>
                    <strong>Exam Structure:</strong> Hindi exams consist of two parts — <strong>Oral Exam (मौखिक परीक्षा)</strong> and <strong>Written Exam (लिखित परीक्षा)</strong>. Select a class level below to view model papers.
                  </p>
                </div>

                {/* Class Selector Pills */}
                <div className="exam-class-selector">
                  {classLevels.map((lvl) => (
                    <button
                      key={lvl}
                      className={`exam-class-pill ${sampleExamClass === lvl ? 'active' : ''}`}
                      onClick={() => setSampleExamClass(lvl)}
                    >
                      {lvl === 'Gujarati' ? 'Gujarati (गुजराती)' : `${lvl} (कक्षा ${lvl.replace('Class ', '')})`}
                    </button>
                  ))}
                </div>

                {/* Oral vs Written Toggle */}
                <div className="exam-part-tabs">
                  <button
                    className={`exam-part-btn ${sampleExamPart === 'oral' ? 'active' : ''}`}
                    onClick={() => setSampleExamPart('oral')}
                  >
                    🗣️ Part 1: Oral Exam (मौखिक परीक्षा)
                  </button>
                  <button
                    className={`exam-part-btn ${sampleExamPart === 'written' ? 'active' : ''}`}
                    onClick={() => setSampleExamPart('written')}
                  >
                    ✍️ Part 2: Written Exam (लिखित परीक्षा)
                  </button>
                </div>

                {/* Class 201A / 201B Content */}
                {sampleExamClass === 'Class 201A' || sampleExamClass === 'Class 201B' ? (
                  sampleExamPart === 'oral' ? (
                    <div className="model-paper-card">
                      <div className="model-paper-header">
                        <h3>Hindi 201 Model Paper — Oral Exam (मौखिक परीक्षा)</h3>
                        <span className="total-marks-badge">Total Marks (कुल संख्या): 30</span>
                      </div>

                      <div className="table-responsive" style={{ marginBottom: '22px' }}>
                        <table className="exam-rubric-table">
                          <thead>
                            <tr>
                              <th>पढ़ना (Reading)</th>
                              <th>सुनना (Listening)</th>
                              <th>बोलना (Speaking)</th>
                              <th>प्रस्तुति (Presentation)</th>
                              <th>Total (कुल संख्या)</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td>Real-life materials / books / unseen materials</td>
                              <td>Follow the instructions (Teacher &amp; Student)</td>
                              <td>Interpersonal Activity (Student to Student)</td>
                              <td>Memorized Prarthana / poems &amp; presentation</td>
                              <td><strong>30</strong></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      <div className="exam-section-block reading-sec">
                        <div className="exam-sec-header">
                          <h4>1. पढ़ना (Reading) — Time Limit: 2 Minutes</h4>
                          <span className="sec-points">5 Marks</span>
                        </div>
                        <p className="sec-instruction">Read the passage and dialogue below clearly:</p>

                        <div className="hindi-passage-box">
                          <p>
                            आज रविवार है। मैं तैरने जाऊँगा। मेरे घर के सामने सड़क है। मैं किताब पढूँगा। आपके पास कैसी किताब है। आपका घर कैसा है? यह मेज़ कैसी है? ये कितने पैसे हैं। आजकल गैस बहुत मँहगी है। आपका कमरा मेरे जैसा है। शरद की साइकिल मेरी साइकिल जैसी है। लड़के मैदान में खेल रहे हैं। यह कागज़ कैसा है? यह कलम कैसा है। यह मेरा फ़ैसला है। जैन मुनि कठिन उपवास करते हैं। बैसाखी के दिन लोग खुश होकर नाचते हैं।
                          </p>
                        </div>

                        <div className="hindi-dialogue-box">
                          <p><strong>नीरजः</strong> मैं विद्यालय / पाठशाला / स्कूल जा रहा हूँ। आज डिब्बे में क्या दिया है?</p>
                          <p><strong>माँः</strong> आज मैं ने सैंडविच और कुछ लड्डू दिये हैं। बेटा समय से वापस आ जाना।</p>
                          <p><strong>नीरजः</strong> हाँ माता जी! स्कूल ख़त्म होते ही सीधा घर आऊँगा।</p>
                        </div>
                      </div>

                      <div className="exam-section-block listening-sec">
                        <div className="exam-sec-header">
                          <h4>2. सुनना (Listening)</h4>
                        </div>
                        <p className="sec-instruction">
                          <strong>Objective:</strong> Students need to comprehend and show that they have understood the language and can reproduce the language through action or through speech.
                        </p>
                        <p className="sec-sub-label">Sample Teacher Prompts / Instructions:</p>
                        <ul className="exam-prompts-list">
                          <li>नोट बुक में घर और मेज़ शब्द को लिखिए |</li>
                          <li>कुर्सी से उठिये और अपने कमरे से बाहर जाइए |</li>
                          <li>आप जहाँ बैठे हैं, उस कमरे का दरवाज़ा बंद कीजिये |</li>
                          <li>मेरे white बोर्ड पर एक घर, दो पेड़ों के ऊपर चार आम के फल बनाइये |</li>
                          <li>भारत के बारे में दो वाक्य बताइये |</li>
                          <li>उस घड़ी के अन्दर क्या है ?</li>
                          <li>आज का मौसम सुबह में कैसा था और दोपहर में कैसा है ?</li>
                          <li>इस समय कितना बज रहा है ? या क्या समय हो रहा है?</li>
                          <li>तीस तक गिनती बोलिए |</li>
                        </ul>
                      </div>

                      <div className="exam-section-block speaking-sec">
                        <div className="exam-sec-header">
                          <h4>3. बोलना — Interpersonal Speaking</h4>
                        </div>
                        <p className="sec-instruction">
                          <strong>Objective:</strong> Unrehearsed language — क्लास में सीखी शब्दावली और भाषा के आधार पर बच्चे बातचीत कर पाएँ। Teacher will give the situation and students will talk to each other.
                        </p>
                        <ol className="exam-situations-list">
                          <li>You are in a party and you are talking about food.</li>
                          <li>You are in a party and talk to someone about your family and your pet.</li>
                          <li>
                            In your school, you know about Janmashtami, Diwali, Ganesh Puja...
                            <br />• Ganesh Puja के बारे में दो वाक्य बोलिए |
                            <br />• Diwali के बारे में दो वाक्य बताइये |
                          </li>
                          <li>Tell 3 sentences about yourself OR about your favourite animal.</li>
                        </ol>
                      </div>

                      <div className="exam-section-block presentation-sec">
                        <div className="exam-sec-header">
                          <h4>4. प्रस्तुति (Presentation) — Memorized Materials</h4>
                        </div>
                        <p className="sec-instruction">
                          <strong>Objective:</strong> Recite Balvihar prayers. Teacher will check <strong>उच्चारण</strong> (pronunciation), <strong>याददाश्त</strong> (memory), <strong>भाव-गति</strong> (pace), और <strong>उचित शारीरिक मुद्रा</strong> (posture).
                        </p>
                        <div className="presentation-details-box">
                          <p><strong>Prayers (Teacher's Pick):</strong> Ganesh Vandana, Saraswati Vandana, Gayatri Mantra, Guru Vandana, <em>Ish hame deta hai sab kuch...</em></p>
                          <p style={{ marginTop: '8px' }}><strong>Requirement:</strong> हर बच्चे को कम से कम ४ प्रार्थना बोलनी है (Each child must recite at least 4 prayers).</p>
                          <div className="compulsory-prayer-alert">
                            ⚠️ <strong>Note:</strong> <em>"Ish hame deta hai sab kuch..." (ईश हमें देता है सबकुछ...)</em> is <strong>compulsory</strong>.
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="model-paper-card empty-exam-state">
                      <h3>{sampleExamClass} Model Paper — Written Exam (लिखित परीक्षा)</h3>
                      <p>The {sampleExamClass} Written Exam sample paper has not been uploaded yet. Please check back closer to the exam date.</p>
                    </div>
                  )
                ) : (
                  <div className="model-paper-card empty-exam-state">
                    <h3>{sampleExamClass} — {sampleExamPart === 'oral' ? 'Oral Exam (मौखिक परीक्षा)' : 'Written Exam (लिखित परीक्षा)'}</h3>
                    <p>Sample exam materials for {sampleExamClass} will be posted here soon.</p>
                  </div>
                )}
              </div>
            ) : activeTab === 'Resources' && selectedSubItem === 'Prayers' ? (
              /* 3. BALVIHAR PRAYERS SECTION */
              <div className="prayers-container">
                <div className="prayers-header-card">
                  <div className="vhpa-badge">Accredited by Georgia Accrediting Commission | VHPA</div>
                  <h3 className="prayers-main-title">बालविहार प्रार्थना पुस्तिका (Balvihar Assembly Prayers)</h3>
                  <p className="prayers-subtitle">
                    Invocations, mantras, and assembly prayers recited at Balvihar Hindi School Atlanta.
                  </p>
                </div>

                {prayerEntries.map((item, index) => (
                  <div key={index} className="prayer-card">
                    <div className="prayer-badge">{item.badge}</div>
                    <div
                      className={`prayer-verse ${item.centered ? 'centered-verse' : ''}`}
                      style={{ whiteSpace: 'pre-line', marginTop: '12px' }}
                    >
                      {item.verse}
                    </div>
                    {item.transliteration && (
                      <div
                        className="prayer-transliteration"
                        style={{
                          whiteSpace: 'pre-line',
                          fontStyle: 'italic',
                          color: '#555',
                          marginTop: '10px',
                          lineHeight: '1.55',
                        }}
                      >
                        {item.transliteration}
                      </div>
                    )}
                    {item.meaning && (
                      <div className="prayer-meaning" style={{ whiteSpace: 'pre-line', marginTop: '10px' }}>
                        <strong>Meaning:</strong> {item.meaning}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : activeTab === 'Resources' && selectedSubItem === 'Spelling Bee' ? (
              /* 4. SPELLING BEE STUDY PORTAL */
              <div className="spellingbee-container">
                <div className="spellingbee-header-card">
                  <div className="vhpa-motto">“सा विद्या या विमुक्तये” — Knowledge is that which liberates</div>
                  <p>
                    Official guidelines, विभक्ति (Vibhakti) breakdown rules, अनुस्वार (Anuswaar) grammar standards, and Class 103 practice vocabulary accredited by the Georgia Accrediting Commission.
                  </p>
                </div>

                <div className="doc-tabs-row">
                  <button
                    className={`doc-tab-btn ${spellingBeeDocTab === 'steps' ? 'active' : ''}`}
                    onClick={() => setSpellingBeeDocTab('steps')}
                  >
                    📋 Guidelines &amp; Steps (नियम एवं प्रक्रिया)
                  </button>
                  <button
                    className={`doc-tab-btn ${spellingBeeDocTab === 'vibhakti' ? 'active' : ''}`}
                    onClick={() => setSpellingBeeDocTab('vibhakti')}
                  >
                    🔤 Vibhakti Rules (विभक्ति नियम)
                  </button>
                  <button
                    className={`doc-tab-btn ${spellingBeeDocTab === 'anuswaar' ? 'active' : ''}`}
                    onClick={() => setSpellingBeeDocTab('anuswaar')}
                  >
                    ✨ Anuswaar &amp; Sanyam (अनुस्वार एवं संयम नियम)
                  </button>
                  <button
                    className={`doc-tab-btn ${spellingBeeDocTab === 'words103' ? 'active' : ''}`}
                    onClick={() => setSpellingBeeDocTab('words103')}
                  >
                    📖 Class 103 Practice List (कक्षा १०३ शब्द सूची)
                  </button>
                </div>

                {spellingBeeDocTab === 'steps' && (
                  <div className="doc-content-pane">
                    <h3 className="pane-title">Steps of Spelling Bee &amp; Important Rules</h3>
                    <div className="rule-step-box">
                      <h4>Round Procedures &amp; Time Limit</h4>
                      <ol className="styled-procedure-list">
                        <li>Students will come up to the board.</li>
                        <li>Teachers will pronounce the word <strong>only once</strong>.</li>
                        <li>Students have the choice to ask the teacher to repeat the word. If they ask, the teacher will repeat it (<strong>maximum 2 times</strong>).</li>
                        <li>Students will write the word on the board.</li>
                        <li>Students will then write and read the <strong>विभक्ति (Vibhakti)</strong>.</li>
                        <li>Students pronounce the whole word correctly and state its <strong>meaning in English</strong>, which signals the end of their turn.</li>
                        <li>Students can correct their mistakes within the time limit.</li>
                        <li>The Volunteer keeps track of time (<strong>60 seconds limit</strong>).</li>
                      </ol>
                    </div>

                    <div className="rounds-summary-grid">
                      <div className="round-card">
                        <h5>1st Round</h5>
                        <p>Words from mandatory word list. Eliminated students sit in back and write words with विभक्ति on paper.</p>
                      </div>
                      <div className="round-card">
                        <h5>2nd Round</h5>
                        <p>Advancing qualifiers compete. Eliminated students continue practicing and writing words with विभक्ति on paper.</p>
                      </div>
                      <div className="round-card">
                        <h5>3rd Round &amp; Winners</h5>
                        <p>Final round. 1st &amp; 2nd place winners are officially announced by the teacher.</p>
                      </div>
                    </div>

                    <div className="important-callout">
                      <h4>⚠️ Important Rules to Remember</h4>
                      <ul>
                        <li>Students will be eliminated if they mispronounce, misspell, or fail to state the correct word at the end.</li>
                        <li>Please do not teach, explain, dictate, or break the word while pronouncing during the competition.</li>
                        <li>If a student makes a mistake due to teacher pronunciation (e.g. <code>छ</code> vs <code>क्ष</code>, <code>फ़</code> vs <code>फ</code>, or <code>स</code> vs <code>श</code>) and the dispute is unresolved, the student receives a new word.</li>
                        <li>If a dispute happens, do not eliminate the student; note the student's exact spelling on the tally sheet and allow them to continue until coordinator review.</li>
                      </ul>
                    </div>
                  </div>
                )}

                {spellingBeeDocTab === 'vibhakti' && (
                  <div className="doc-content-pane">
                    <h3 className="pane-title">Spelling Bee Vibhakti Rules for Study (विभक्ति विच्छेद नियम)</h3>
                    <div className="sample-vibhakti-table-wrap">
                      <table className="vibhakti-table">
                        <thead>
                          <tr>
                            <th>शब्द (Word)</th>
                            <th>विभक्ति विच्छेद (Breakdown)</th>
                            <th>शब्द श्रेणी (Category)</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr><td><strong>कल</strong></td><td>क् + अ + ल् + अ</td><td>साधारण शब्द (Basic)</td></tr>
                          <tr><td><strong>लड़की</strong></td><td>ल् + अ + ड़् + अ + क् + ई</td><td>दीर्घ मात्रा (Vowel Ending)</td></tr>
                          <tr><td><strong>ऋषि</strong></td><td>ऋ + ष् + इ</td><td>ऋ वर्ण (Rishi)</td></tr>
                          <tr><td><strong>वृक्ष</strong></td><td>व् + ऋ + क् + ष् + अ</td><td>ऋ कार एवं संयुक्त वर्ण</td></tr>
                          <tr><td><strong>मैं</strong></td><td>म् + ऐं</td><td>अनुस्वार युक्त स्वर</td></tr>
                          <tr><td><strong>अच्छा</strong></td><td>अ + च् + छ् + आ</td><td>संयुक्त व्यंजन (Conjunct)</td></tr>
                          <tr><td><strong>छुट्टी</strong></td><td>छ् + उ + ट् + ट् + ई</td><td>द्वित्व व्यंजन (Double Consonant)</td></tr>
                          <tr><td><strong>गंगा</strong></td><td>ग् + अ + ङ् + ग् + आ</td><td>पंचमाक्षर (क वर्ग - ङ)</td></tr>
                          <tr><td><strong>अंगूर</strong></td><td>अ + ङ् + ग् + ऊ + र् + अ</td><td>पंचमाक्षर (क वर्ग - ङ)</td></tr>
                          <tr><td><strong>पंजाब</strong></td><td>प् + अ + ञ् + ज् + आ + ब् + अ</td><td>पंचमाक्षर (च वर्ग - ञ)</td></tr>
                          <tr><td><strong>पंडित</strong></td><td>प् + अ + ण् + ड् + इ + त् + अ</td><td>पंचमाक्षर (ट वर्ग - ण)</td></tr>
                          <tr><td><strong>चंदा</strong></td><td>च् + अ + न् + द् + आ</td><td>पंचमाक्षर (त वर्ग - न)</td></tr>
                          <tr><td><strong>सम्बन्ध</strong></td><td>स् + अ + म् + ब् + अ + न् + ध् + अ</td><td>पंचमाक्षर (प वर्ग - म, त वर्ग - न)</td></tr>
                          <tr><td><strong>कर्म</strong></td><td>क् + अ + र् + म् + अ</td><td>रेफ़ 'र्' (Reph)</td></tr>
                          <tr><td><strong>क्रम</strong></td><td>क् + र् + अ + म् + अ</td><td>पदेन '्र' (Paden)</td></tr>
                          <tr><td><strong>राष्ट्र</strong></td><td>र् + आ + ष् + ट् + र् + अ</td><td>पदेन '्र' (Trishul/Rashtra)</td></tr>
                          <tr><td><strong>संस्कार</strong></td><td>स् + अं + स् + क् + आ + र् + अ</td><td>अनुस्वार (य-ह वर्ग से पूर्व)</td></tr>
                          <tr><td><strong>कक्षा</strong></td><td>क् + अ + क् + ष् + आ</td><td>संयुक्त वर्ण (क्ष = क् + ष्)</td></tr>
                          <tr><td><strong>क्षत्रिय</strong></td><td>क् + ष् + अ + त् + र् + इ + य् + अ</td><td>संयुक्त वर्ण (क्ष, त्र)</td></tr>
                          <tr><td><strong>छात्र</strong></td><td>छ् + आ + त् + र् + अ</td><td>संयुक्त वर्ण (त्र = त् + र्)</td></tr>
                          <tr><td><strong>ज्ञान</strong></td><td>ज् + ञ् + आ + न् + अ</td><td>संयुक्त वर्ण (ज्ञ = ज् + ञ्)</td></tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {spellingBeeDocTab === 'anuswaar' && (
                  <div className="doc-content-pane">
                    <h3 className="pane-title">अनुस्वार एवं संयम नियम (Spelling Bee Niyam for Anuswaar &amp; Sanyam)</h3>
                    <div className="concept-card">
                      <h4>1. य, र, ल, व, श, ष, स, ह से पूर्व अनुस्वार नियम</h4>
                      <p>
                        अनुस्वार के बाद यदि <strong>य, र, ल, व, श, ष, स, ह</strong> वर्ण आते हैं, तो अनुस्वार केवल बिंदु (•) के रूप में प्रयोग होता है।
                      </p>
                      <div className="example-tag-row">
                        <span><strong>स् + अं + य् + अ + म् + अ</strong> = संयम</span>
                        <span><strong>व् + अं + श् + अ</strong> = वंश</span>
                      </div>
                      <p style={{ marginTop: '8px' }}>
                        <em>शुद्ध रूप:</em> कंस, दंश, संयम, संवाद, संलग्न, संसर्ग, संहार, संरचना, संरक्षण।
                      </p>
                    </div>

                    <div className="concept-card">
                      <h4>2. पंचमाक्षर वर्ग नियम (क से प वर्ग)</h4>
                      <ul className="varga-list">
                        <li><strong>क वर्ग:</strong> गंगा ➔ गङ्गा</li>
                        <li><strong>च वर्ग:</strong> मंजूषा ➔ मञ्जूषा</li>
                        <li><strong>ट वर्ग:</strong> झंडा ➔ झण्डा</li>
                        <li><strong>त वर्ग:</strong> धंधा ➔ धन्धा</li>
                        <li><strong>प वर्ग:</strong> कंबल ➔ कम्बल</li>
                      </ul>
                    </div>
                  </div>
                )}

                {spellingBeeDocTab === 'words103' && (
                  <div className="doc-content-pane">
                    <h3 className="pane-title">Class 103 Practice Word Bank (कक्षा १०३ अभ्यास शब्द)</h3>

                    {/* Quick Practice Links for Class 103 Spelling Bee */}
                    <div className="links-cards-grid">
                      <a
                        href="https://quizlet.com/1249184253/103-balvihar-spelling-bee-list-flash-cards/?i=2sru16&x=1jqt"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="resource-link-card quizlet-card"
                      >
                        <div className="link-card-badge badge-quizlet">Quizlet Flashcards</div>
                        <h4>103 Balvihar Spelling Bee List</h4>
                        <p>Practice these words with interactive flashcards, spelling, and matching games.</p>
                        <span className="link-action-text">Open Quizlet ↗</span>
                      </a>

                      <a
                        href="https://dashboard.blooket.com/set/6b2440117be369295858bb40"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="resource-link-card quizlet-card"
                      >
                        <div className="link-card-badge badge-quizlet">Blooket Game</div>
                        <h4>103 Spelling Bee Blooket</h4>
                        <p>Review the Class 103 Spelling Bee vocabulary with fun game modes on Blooket.</p>
                        <span className="link-action-text">Open Blooket ↗</span>
                      </a>
                    </div>

                    <div className="word-bank-cloud">
                      {[
                        'आप (formal You)', 'हम (we)', 'यह (this)', 'वह (that)', 'सब (all)', 'कब (when)', 'कल (tomorrow/yesterday)',
                        'घर (home/house)', 'बहन (sister)', 'इधर (This side)', 'उधर (That side)', 'ऊपर (Up)', 'नीचे (down)', 'आज (today)', 'था (was)',
                        'इसका (His/her)', 'आपका (your)', 'इनका (their)', 'पढ़ (read)', 'चल (walk)', 'पकड़ (catch)', 'उठ (get up)',
                        'कर (do)', 'भर (fill)', 'चढ़ (climb)', 'समझ (understand)', 'कौन (who)', 'कैसी (how-f)', 'कैसा (how-m)',
                        'कैसे (how-p)', 'मीठा (sweet)', 'तीखा (spicy)', 'फीका (bland)', 'कड़वा (bitter)', 'भारी (heavy)', 'नया (new)',
                        'पुराना (old thing)', 'बुरा (bad)', 'बाहर (outside)', 'चिकना (smooth)', 'गहरा (deep)', 'साफ़ (clean)',
                        'बूढ़ा (old person)', 'बड़ा (big)', 'खाली (empty)', 'भरा (full)', 'हमेशा (always)', 'कितनी (how much-f)',
                        'कितना (how much-m)', 'कितने (how many)', 'और (and)', 'है (is)', 'हो (are)', 'मैं (I)', 'हूँ (am)', 'हैं (are)',
                        'थीं (were)', 'नहीं (no)', 'हाँ (yes)', 'कहाँ (where)', 'यहाँ (here)', 'वहाँ (there)', 'खाना (food/to eat)', 'खिड़की (window)',
                        'लेकिन (but)', 'या (or)', 'अगर (if)', 'फिर (again)', 'जब (when)', 'इसलिये (therefore)', 'तो (then)',
                        'पानी (water)', 'खेत (farm/field)', 'खेलना (to play)', 'खोलना (to open)', 'खोना (to lose)', 'गाय (cow)', 'गिलास (glass/tumbler)',
                        'गुरुवार (Thursday)', 'गोल (round/circle)', 'घोड़ा (horse)', 'चाबी (key)', 'चिड़िया (bird/sparrow)',
                        'पक्षी (bird)', 'पहाड़ (mountain)', 'चीता (cheetah/leopard)', 'छाया (shadow/shade)', 'छोटा (small)', 'जीभ (tongue)',
                        'जीतना (to win)', 'झरना (waterfall/stream)', 'झोला (bag/sack)', 'टमाटर (tomato)', 'तकिया (pillow)', 'तापमान (temperature)',
                        'तीसरी (third-f)', 'तुम (you-informal)', 'थाली (plate/platter)', 'दरवाजा (door)', 'दिन (day)', 'दिवाली (Diwali)',
                        'दुनिया (world)', 'दूध (milk)', 'देना (to give)', 'दौड़ना (to run)', 'धूप (sunlight)', 'आकाश (sky)',
                        'धरती (earth/land)', 'नदी (river)', 'नमकीन (salty/savory snack)', 'पीला (yellow)', 'पूरब (east)', 'पेड़ (tree)',
                        'पैदल (on foot/walking)', 'पैसा (money/coin)', 'फूल (flower)', 'फूलगोभी (cauliflower)', 'फ़ौरन (immediately)',
                        'बकरी (goat)', 'बदली (cloud/overcast)', 'बरसात (rain/rainy season)', 'बहुवचन (plural)', 'बाघ (tiger)', 'बिजली (electricity/lightning)',
                        'बुधवार (Wednesday)', 'बैल (bull/ox)', 'भाई (brother)', 'भारत (India)', 'भालू (bear)', 'भाषा (language)', 'भोजन (food/meal)',
                        'मछली (fish)', 'माता (mother)', 'महीना (month)', 'माथा (forehead)', 'मुझे (to me/me)', 'मेरा (my/mine-m)', 'मेरी (my/mine-f)',
                        'मैदान (ground/field)', 'मोटा (fat/thick)', 'मोर (peacock)', 'मौसम (weather/season)', 'रख (keep/put)',
                        'रखवाली (guarding)', 'रात (night)', 'रायता (raita)', 'रेखा (line)', 'पाठशाला (school)', 'लड़का (boy)', 'लड़के (boys)',
                        'लहसुन (garlic)', 'शनिवार (Saturday)', 'शाकाहारी (vegetarian)', 'शाम (evening)', 'शुरू (start/begin)', 'सफ़ेद (white)',
                        'सबसे (most/above all)', 'सुबह (morning)', 'सागर (ocean/sea)', 'साथ (together/with)', 'सात (seven)', 'साल (year)',
                        'साथी (companion/friend)', 'सीधी (straight/simple)', 'कृपया (please)', 'गृहकार्य (homework)', 'सूरज (sun)',
                        'सोमवार (Monday)', 'हवा (wind/air)', 'हरा (green)', 'हार (defeat/garland)', 'हाथ (hand)', 'हाथी (elephant)', 'हिरन (deer)'
                      ].map((item, idx) => (
                        <span key={idx} className="word-chip">{item}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : activeTab === 'Attendance' ? (
              canViewAttendance ? (
                /* 5. Attendance Table (Teachers & Admins Only) */
                <div className="attendance-view-container">
                  <div className="attendance-header-meta">
                    <div>
                      <p className="attendance-subtitle">
                        Attendance Record for {activeClassSelected} (उपस्थिति अभिलेख — {activeRoster.length}{' '}
                        {activeRoster.length === 1 ? 'Student' : 'Students'})
                      </p>
                      <small className="privacy-notice-text">
                        🔒 Personal information (names &amp; emails) is hidden behind Student IDs.
                      </small>
                    </div>

                    <div className="attendance-controls-group">
                      {canEditAttendance && (
                        <>
                          <span className="save-status-pill">{saveStatus}</span>
                          <button
                            className="privacy-toggle-btn"
                            onClick={() => setShowStudentInfo(!showStudentInfo)}
                          >
                            {showStudentInfo ? '🙈 Hide Personal Info' : '👁️ Reveal Names & Emails (Staff)'}
                          </button>
                        </>
                      )}

                      <div
                        className={`role-permission-tag ${
                          canEditAttendance ? 'perm-allowed' : 'perm-locked'
                        }`}
                      >
                        {canEditAttendance ? (
                          <span>✏️ Edit Access Granted ({resolvedRole})</span>
                        ) : (
                          <span>🔒 View-Only Mode (Staff Only)</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick Class Switcher Pills inside Attendance */}
                  <div className="exam-class-selector">
                    {classLevels.map((lvl) => (
                      <button
                        key={lvl}
                        className={`exam-class-pill ${activeClassSelected === lvl ? 'active' : ''}`}
                        onClick={() => setSelectedSubItem(lvl)}
                      >
                        {lvl === 'Gujarati' ? 'Gujarati (गुजराती)' : `${lvl} (कक्षा ${lvl.replace('Class ', '')})`}
                      </button>
                    ))}
                  </div>

                  <div className="table-responsive">
                    <table className="attendance-table">
                      <thead>
                        <tr>
                          <th className="student-col">
                            {canEditAttendance && showStudentInfo
                              ? 'Student ID & Info'
                              : 'Student ID (विद्यार्थी पहचान संख्या)'}
                          </th>
                          {attendanceDates.map((d) => (
                            <th key={d.date} className="date-col">
                              <div>{d.date}</div>
                              <small className="th-hindi">{d.hindiDate}</small>
                            </th>
                          ))}
                          <th className="total-col">
                            <div>Total Attendance</div>
                            <small className="th-hindi">कुल उपस्थिति</small>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeRoster.map((student) => {
                          const totalClasses = attendanceDates.length;
                          const presentCount = attendanceDates.reduce(
                            (count, d) => count + (attendanceRecords[student.id]?.[d.date] ? 1 : 0),
                            0
                          );

                          return (
                            <tr key={student.id}>
                              <td className="student-name-cell">
                                <div className="student-id-badge">{student.id}</div>
                                {canEditAttendance && showStudentInfo && (
                                  <div className="staff-revealed-details">
                                    <div
                                      className={`staff-revealed-name ${
                                        student.isPlaceholder ? 'placeholder-student-name' : ''
                                      }`}
                                    >
                                      {student.name}
                                    </div>
                                    <div className="student-email-sub">{student.email}</div>
                                  </div>
                                )}
                              </td>
                              {attendanceDates.map((d) => {
                                const isPresent = !!attendanceRecords[student.id]?.[d.date];
                                return (
                                  <td key={d.date} className="status-cell">
                                    <label
                                      className={`checkbox-label-container ${
                                        !canEditAttendance ? 'disabled-cursor' : ''
                                      }`}
                                      title={
                                        canEditAttendance
                                          ? isPresent
                                            ? 'Mark Absent'
                                            : 'Mark Present'
                                          : 'Locked: View-only'
                                      }
                                    >
                                      <input
                                        type="checkbox"
                                        className="attendance-checkbox"
                                        checked={isPresent}
                                        disabled={!canEditAttendance}
                                        onChange={() => handleCheckboxToggle(student.id, d.date)}
                                      />
                                    </label>
                                  </td>
                                );
                              })}
                              <td className="total-attendance-cell">
                                <span className="total-attendance-badge">
                                  {presentCount} / {totalClasses}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="notice-card">
                  <h3>Access Restricted (प्रवेश प्रतिबंधित)</h3>
                  <p>Attendance records are only visible to Teachers and Admins.</p>
                </div>
              )
            ) : activeTab === 'Calendar' ? (
              /* 6. Calendar View */
              <div className="calendar-interactive-wrapper">
                <div className="calendar-legend-bar">
                  <div className="legend-tag legend-location">
                    <span className="dot dot-nhs"></span>
                    <strong>NHS</strong> = Norcross High School
                  </div>
                  <div className="legend-pills">
                    <span className="pill pill-in-person">● Regular (@NHS)</span>
                    <span className="pill pill-online">● Online (ऑनलाइन)</span>
                    <span className="pill pill-special">● Special Events / SAC</span>
                    <span className="pill pill-exam">● Oral / Exam</span>
                  </div>
                </div>

                <div className="calendar-nav-toolbar">
                  <button
                    className="month-btn-nav"
                    disabled={calendarMonthIndex === 0}
                    onClick={() => setCalendarMonthIndex((prev) => Math.max(0, prev - 1))}
                  >
                    ◀ Previous Month
                  </button>

                  <div className="current-month-heading">
                    <span className="eng-month-text">{currentMonthData.name}</span>
                    <span className="hin-month-text">({currentMonthData.hindiName})</span>
                  </div>

                  <button
                    className="month-btn-nav"
                    disabled={calendarMonthIndex === fullCalendarMonths.length - 1}
                    onClick={() =>
                      setCalendarMonthIndex((prev) =>
                        Math.min(fullCalendarMonths.length - 1, prev + 1)
                      )
                    }
                  >
                    Next Month ▶
                  </button>
                </div>

                <div className="month-quick-selector">
                  {fullCalendarMonths.map((m, idx) => (
                    <button
                      key={m.name}
                      className={`month-tab-chip ${calendarMonthIndex === idx ? 'active' : ''}`}
                      onClick={() => setCalendarMonthIndex(idx)}
                    >
                      {m.name.split(' ')[0]} '{m.year.toString().slice(-2)}
                    </button>
                  ))}
                </div>

                <div className="calendar-box-container">
                  <div className="calendar-weekdays-grid">{headers}</div>
                  <div className="calendar-days-grid">{boxes}</div>
                </div>
              </div>
            ) : activeTab === 'Class' ? (
              /* 7. Class Agenda / Planner Date Tabs View (Admins, Teachers & Teacher Assistants can upload/edit) */
              <div className="class-201-container">
                {/* Class Switcher Pills */}
                <div className="exam-class-selector">
                  {classLevels.map((lvl) => (
                    <button
                      key={lvl}
                      className={`exam-class-pill ${activeClassSelected === lvl ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedSubItem(lvl);
                        setIsEditingAgenda(false);
                      }}
                    >
                      {lvl === 'Gujarati' ? 'Gujarati (गुजराती)' : `${lvl} (कक्षा ${lvl.replace('Class ', '')})`}
                    </button>
                  ))}
                </div>

                {/* Date Tabs */}
                <div className="date-tabs-row">
                  {classAgendaDates.map((item) => (
                    <button
                      key={item.id}
                      className={`date-tab-button ${
                        selectedDateTab === item.label ? 'active' : ''
                      }`}
                      onClick={() => {
                        setSelectedDateTab(item.label);
                        setIsEditingAgenda(false);
                      }}
                    >
                      <span className="date-eng">{item.label}</span>
                      <span className="date-hin">({item.hindiLabel})</span>
                    </button>
                  ))}
                </div>

                {/* Planner Toolbar for Admins, Teachers & Teacher Assistants */}
                {canEditPlanner && (
                  <div className="planner-admin-toolbar">
                    <span className="planner-role-note">
                      ✏️ Staff Planner Controls ({resolvedRole})
                      {agendaSaveStatus && <strong className="agenda-save-badge"> • {agendaSaveStatus}</strong>}
                    </span>
                    {!isEditingAgenda && (
                      <button className="planner-edit-btn" onClick={startEditingAgenda}>
                        {savedCustomEntry ? '✏️ Edit Uploaded Lesson Plan' : '➕ Upload Lesson Plan / Homework'}
                      </button>
                    )}
                  </div>
                )}

                {/* Active Panel: Edit Form OR Saved Custom Plan OR Default Class Content */}
                <div className="date-active-panel">
                  {isEditingAgenda && canEditPlanner ? (
                    <form onSubmit={handleSaveAgenda} className="agenda-editor-form">
                      <h3 className="hindi-title">
                        Upload / Edit Planner — {activeClassSelected} ({activeDateData.label})
                      </h3>

                      <div className="agenda-form-group">
                        <label>Lesson Title / Topic (पाठ का नाम)</label>
                        <input
                          type="text"
                          placeholder="e.g. पाठ ४ “हमारा परिवार” (Lesson 4: Our Family)"
                          value={agendaDraft.lessonTitle}
                          onChange={(e) =>
                            setAgendaDraft({ ...agendaDraft, lessonTitle: e.target.value })
                          }
                          required
                        />
                      </div>

                      <div className="agenda-form-group">
                        <label>Class Work (कक्षा कार्य)</label>
                        <textarea
                          rows="3"
                          placeholder="Enter classwork activities, workbook pages, or instructions..."
                          value={agendaDraft.classwork}
                          onChange={(e) =>
                            setAgendaDraft({ ...agendaDraft, classwork: e.target.value })
                          }
                        />
                      </div>

                      <div className="agenda-form-group">
                        <label>Homework &amp; Due Date (गृहकार्य)</label>
                        <textarea
                          rows="3"
                          placeholder="Enter homework assignments, reading logs, and due dates..."
                          value={agendaDraft.homework}
                          onChange={(e) =>
                            setAgendaDraft({ ...agendaDraft, homework: e.target.value })
                          }
                        />
                      </div>

                      <div className="agenda-form-group">
                        <label>Additional Notes / Links (अतिरिक्त सूचना)</label>
                        <textarea
                          rows="2"
                          placeholder="Optional reminders, Quizlet links, or parent notes..."
                          value={agendaDraft.notes}
                          onChange={(e) =>
                            setAgendaDraft({ ...agendaDraft, notes: e.target.value })
                          }
                        />
                      </div>

                      <div className="agenda-form-actions">
                        <button type="submit" className="planner-save-btn">
                          💾 Save &amp; Publish to Portal
                        </button>
                        <button
                          type="button"
                          className="planner-cancel-btn"
                          onClick={() => setIsEditingAgenda(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : savedCustomEntry ? (
                    <div className="date-content-panel">
                      <h3 className="hindi-title">
                        बालविहार {activeClassSelected === 'Gujarati' ? 'गुजराती' : `कक्षा ${activeClassSelected.replace('Class ', '')}`} — {activeDateData.hindiLabel}
                      </h3>
                      {savedCustomEntry.lessonTitle && (
                        <p className="lesson-badge">{savedCustomEntry.lessonTitle}</p>
                      )}

                      {savedCustomEntry.classwork && (
                        <div className="work-block classwork-block">
                          <h4>Class Work (कक्षा कार्य)</h4>
                          <p className="multiline-plan-text">{savedCustomEntry.classwork}</p>
                        </div>
                      )}

                      {savedCustomEntry.homework && (
                        <div className="work-block homework-block">
                          <h4>Homework (गृहकार्य)</h4>
                          <p className="multiline-plan-text">{savedCustomEntry.homework}</p>
                        </div>
                      )}

                      {savedCustomEntry.notes && (
                        <div className="warning-note">
                          📌 <strong>Notes:</strong>{' '}
                          <span className="multiline-plan-text">{savedCustomEntry.notes}</span>
                        </div>
                      )}

                      <div className="plan-updated-meta">
                        Last updated by {savedCustomEntry.updatedBy} on {savedCustomEntry.updatedAt}
                      </div>
                    </div>
                  ) : (activeClassSelected === 'Class 201A' || activeClassSelected === 'Class 201B') && activeDateData.content ? (
                    activeDateData.content
                  ) : (
                    <div className="date-content-panel">
                      <h3 className="hindi-title">
                        बालविहार {activeClassSelected === 'Gujarati' ? 'गुजराती' : `कक्षा ${activeClassSelected.replace('Class ', '')}`} — {activeDateData.hindiLabel}
                      </h3>
                      <div className="info-box" style={{ marginTop: '14px', marginBottom: 0 }}>
                        <p>
                          <strong>{activeClassSelected}</strong> lesson plans, classwork, and homework for{' '}
                          <strong>{activeDateData.label}</strong> have not been posted yet.
                          {canEditPlanner
                            ? ' Click "Upload Lesson Plan / Homework" above to add content for this date.'
                            : ' Please check back soon or refer to your class WhatsApp group for updates.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : activeTab === 'Extracurriculars' && selectedSubItem === 'Festivals' ? (
              /* 8. Festivals Section */
              <div className="prayers-container">
                <div className="prayers-header-card">
                  <div className="vhpa-badge">2026–2027 Academic Year • US Dates</div>
                  <h3 className="prayers-main-title">Major Hindu Festivals (प्रमुख हिंदू त्योहार)</h3>
                  <p className="prayers-subtitle">
                    Dates may vary by one day depending on local time zone and temple panchang.
                  </p>
                </div>

                {festivalsData.map((festival, idx) => (
                  <div key={idx} className="prayer-card">
                    <div className="prayer-badge">{festival.date}</div>
                    <h3 className="prayer-title">{festival.name}</h3>
                    <div className="prayer-meaning">{festival.description}</div>
                  </div>
                ))}
              </div>
            ) : activeTab === 'Extracurriculars' && selectedSubItem === 'SAC' ? (
              /* 9. SAC (Support A Child) Section */
              <div className="prayers-container">
                <div className="prayers-header-card">
                  <div className="vhpa-badge">Mandatory, Graded Activity • Part of Balvihar Curriculum</div>
                  <h3 className="prayers-main-title">Support A Child — SAC (एसएसी)</h3>
                  <p className="prayers-subtitle">
                    A Seva initiative of World Hindu Council of America (VHPA) — “Education Builds A Strong Nation”
                  </p>
                </div>

                {/* Program Overview Card */}
                <div className="prayer-card">
                  <div className="prayer-badge">Program Overview &amp; Curriculum</div>
                  <h3 className="prayer-title">Balvihar &amp; Support A Child (SAC)</h3>
                  <div className="prayer-meaning">
                    Every year, Balvihar supports and participates in the Support A Child (SAC) program of VHPA. Students complete a Project Based Learning (PBL) task that helps them learn about Indian culture &amp; traditions as well as inculcates a sense of &quot;seva&quot; in them. Students will complete a short assignment based on the SAC awareness event. <strong>Note:</strong> The SAC event is part of the Balvihar curriculum, and is a <strong>mandatory, graded activity</strong>.
                  </div>
                </div>

                {/* This Year's Event Card */}
                <div className="prayer-card">
                  <div className="prayer-badge">This Year&apos;s SAC Show</div>
                  <h3 className="prayer-title">&ldquo;Rhythms of India&rdquo;</h3>
                  <div className="prayer-meaning">
                    This year, the SAC show <strong>&ldquo;Rhythms of India&rdquo;</strong> is showcasing Indian traditional dance forms. Entry to this show is <strong>free of charge for Balvihar families</strong>; however, registration is mandatory. For others, there is a <strong>$10 entry fee</strong>.
                  </div>

                  <div className="links-cards-grid" style={{ marginTop: '16px' }}>
                    <a
                      href="https://www.eventbrite.com/e/rhythms-of-india-with-aditi-dance-collective-tickets-1997937395533?aff=oddtdtcreator"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card"
                    >
                      <div className="link-card-badge badge-web">Balvihar Families • Free</div>
                      <h4>Mandatory Registration (Eventbrite)</h4>
                      <p>Reserve free entry for Balvihar families for &ldquo;Rhythms of India&rdquo; with Aditi Dance Collective.</p>
                      <span className="link-action-text">Register on Eventbrite ↗</span>
                    </a>

                    <a
                      href="https://www.paypal.com/ncp/payment/WVHGP8S4S7DN8"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card quizlet-card"
                    >
                      <div className="link-card-badge badge-quizlet">Non-Balvihar Guests • $10</div>
                      <h4>Purchase Tickets (PayPal)</h4>
                      <p>Entry tickets for guests and non-Balvihar families ($10 entry fee).</p>
                      <span className="link-action-text">Buy Tickets on PayPal ↗</span>
                    </a>
                  </div>
                </div>

                {/* About SAC Card */}
                <div className="prayer-card">
                  <div className="prayer-badge">About SAC</div>
                  <h3 className="prayer-title">Support A Child (VHPA Seva Initiative)</h3>
                  <div className="prayer-meaning">
                    Support A Child (SAC) is a Seva initiative of World Hindu Council of America (VHPA). SAC is based on the strong conviction that <strong>&ldquo;Education Builds A Strong Nation&rdquo;</strong> and is dedicated to providing meaningful education and vocational training to underprivileged children in Bharat. It is an initiative of VHPA, a non-profit organization to provide education, housing, food, health care, and good values to underprivileged children from rural and urban parts of India.
                  </div>

                  <div style={{ marginTop: '14px' }}>
                    <a
                      href="https://www.supportachildusa.org/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="resource-link-card"
                      style={{ display: 'inline-block', minWidth: '260px' }}
                    >
                      <div className="link-card-badge badge-lit">Official Website</div>
                      <h4>Support A Child USA</h4>
                      <p>Learn more about SAC programs and how to get involved.</p>
                      <span className="link-action-text">Visit supportachildusa.org ↗</span>
                    </a>
                  </div>
                </div>
              </div>
            ) : activeTab === 'Extracurriculars' && selectedSubItem === 'Annual Function' ? (
              /* 10. Annual Function Section */
              <div className="prayers-container">
                <div className="prayers-header-card">
                  <div className="vhpa-badge">2026–2027 Academic Year • Save the Date</div>
                  <h3 className="prayers-main-title">Annual Function (वार्षिक समारोह)</h3>
                  <p className="prayers-subtitle">
                    Date is set on the school calendar. All other event details are to be determined (TBD).
                  </p>
                </div>

                <div className="prayer-card">
                  <div className="prayer-badge">March 14, 2027</div>
                  <h3 className="prayer-title">Annual Function (वार्षिक समारोह)</h3>
                  <div className="prayer-meaning">
                    <p><strong>Date:</strong> March 14, 2027 (१४ मार्च २०२७)</p>
                    <p style={{ marginTop: '6px' }}><strong>Rehearsal Date:</strong> February 28, 2027 (TBD)</p>
                    <p style={{ marginTop: '6px' }}><strong>Location / Venue:</strong> To be determined (TBD)</p>
                    <p style={{ marginTop: '6px' }}><strong>Time &amp; Schedule:</strong> To be determined (TBD)</p>
                    <p style={{ marginTop: '6px' }}><strong>Program Details &amp; Registration:</strong> To be determined (TBD)</p>
                  </div>
                </div>
              </div>
            ) : activeTab === 'Contact' ? (
              /* 11. Contact Section */
              <div className="prayers-container">
                <div className="prayers-header-card">
                  <div className="vhpa-badge">Balvihar Hindi School Atlanta • Directory</div>
                  <h3 className="prayers-main-title">Contact Us (संपर्क करें)</h3>
                  <p className="prayers-subtitle">
                    Reach out to school administrators, teachers, or website support using the information below.
                  </p>
                </div>

                <div className="prayer-card">
                  <div className="table-responsive">
                    <table className="attendance-table">
                      <thead>
                        <tr>
                          <th>Name (नाम)</th>
                          <th>Position (पद)</th>
                          <th>Email (ईमेल)</th>
                          <th>Phone Number (फ़ोन नंबर)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {contactDirectory.map((person, idx) => (
                          <tr key={idx}>
                            <td><strong>{person.name}</strong></td>
                            <td>{person.position}</td>
                            <td>
                              <a href={`mailto:${person.email}`}>{person.email}</a>
                            </td>
                            <td>
                              <a href={`tel:${person.phone.replace(/\D/g, '')}`}>{person.phone}</a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              /* 12. Default View */
              <div>
                <p className="welcome-instruction">
                  Welcome to the Balvihar Hindi School portal section (बालविहार हिंदी विद्यालय पोर्टल अनुभाग में आपका स्वागत है).
                </p>

                <div className="notice-card">
                  <h3>Recent Announcements (नवीनतम घोषणाएँ)</h3>
                  <ul>
                    <li>
                      Submit weekly Hindi Reading Logs before Saturday 5:00 PM (शनिवार शाम 5:00 बजे से पहले साप्ताहिक हिंदी पठन लॉग जमा करें).
                    </li>
                    <li>
                      Submit Hindi homework and classwork in the next class (अगली कक्षा में हिंदी का गृहकार्य और कक्षा कार्य जमा करें).
                    </li>
                    <li>
                      Practice the Balvihar assembly prayers in the Resources section (संसाधन अनुभाग में दी गई बालविहार प्रार्थनाओं का अभ्यास करें).
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default Dashboard;