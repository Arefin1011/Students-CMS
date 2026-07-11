// server.js
// Student Management System (SMS) - Node.js + Express + MongoDB (Mongoose) + EJS
// Deployable on Render.com. Requires only MONGODB_URI as an environment variable.

const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const session = require('express-session');
const mongoose = require('mongoose');

// ---------------------------------------------------------------------------
// Environment / DB connection
// ---------------------------------------------------------------------------
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('ERROR: MONGODB_URI environment variable is not set.');
  console.error('Please set MONGODB_URI in your Render.com environment variables (Dashboard > Environment) before starting the app.');
  process.exit(1);
}

const app = express();

// ---------------------------------------------------------------------------
// Mongoose Schemas / Models
// ---------------------------------------------------------------------------
const { Schema } = mongoose;

const courseSchema = new Schema({
  name: { type: String, required: true }
});

const subjectSchema = new Schema({
  name: { type: String, required: true },
  course_id: { type: Schema.Types.ObjectId, ref: 'Course' }
});

const userSchema = new Schema({
  full_name: { type: String },
  email: { type: String },
  password: { type: String, default: '123456' },
  role: { type: String, enum: ['admin', 'staff', 'student'] },
  gender: { type: String },
  address: { type: String },
  profile_pic: { type: String, default: 'default.png' },
  course_id: { type: Schema.Types.ObjectId, ref: 'Course' },
  session_id: { type: String }
});

const attendanceSchema = new Schema({
  student_id: { type: Schema.Types.ObjectId, ref: 'User' },
  subject_id: { type: Schema.Types.ObjectId, ref: 'Subject' },
  course_id: { type: Schema.Types.ObjectId, ref: 'Course' },
  status: { type: String },
  date: { type: String }
});

const scoreSchema = new Schema({
  student_id: { type: Schema.Types.ObjectId, ref: 'User' },
  subject_id: { type: Schema.Types.ObjectId, ref: 'Subject' },
  score: { type: Number }
});

const leaveSchema = new Schema({
  user_id: { type: Schema.Types.ObjectId, ref: 'User' },
  role: { type: String },
  date: { type: String },
  message: { type: String },
  status: { type: String, default: 'Pending' },
  created_at: { type: Date, default: Date.now }
});

const notificationSchema = new Schema({
  message: { type: String },
  type: { type: String },
  created_at: { type: Date, default: Date.now }
});

const feedbackSchema = new Schema({
  student_id: { type: Schema.Types.ObjectId, ref: 'User' },
  message: { type: String },
  created_at: { type: Date, default: Date.now }
});

const Course = mongoose.model('Course', courseSchema);
const Subject = mongoose.model('Subject', subjectSchema);
const User = mongoose.model('User', userSchema);
const Attendance = mongoose.model('Attendance', attendanceSchema);
const Score = mongoose.model('Score', scoreSchema);
const Leave = mongoose.model('Leave', leaveSchema);
const Notification = mongoose.model('Notification', notificationSchema);
const Feedback = mongoose.model('Feedback', feedbackSchema);

// ---------------------------------------------------------------------------
// Init default admin
// ---------------------------------------------------------------------------
async function initAdmin() {
  try {
    const existingAdmin = await User.findOne({ role: 'admin' });
    if (!existingAdmin) {
      await User.create({
        full_name: 'Administrator',
        email: 'admin@gmail.com',
        password: '123456',
        role: 'admin'
      });
      console.log('Default admin created: admin@gmail.com / 123456');
    }
  } catch (err) {
    console.error('Error initializing default admin:', err);
  }
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

app.use(session({
  secret: 'secret_key_cms',
  resave: false,
  saveUninitialized: true
}));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));

function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  next();
}

// ---------------------------------------------------------------------------
// Auth Routes
// ---------------------------------------------------------------------------
app.get('/', (req, res) => {
  res.redirect('/app');
});

app.get('/login', (req, res) => {
  res.render('login', { error: req.query.error || null });
});

app.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email, password: password });
    if (user) {
      req.session.user = user;
      return res.redirect('/app?page=dashboard');
    }
    return res.redirect('/login?error=Invalid credentials');
  } catch (err) {
    console.error('Login error:', err);
    return res.redirect('/login?error=Database Error');
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

// ---------------------------------------------------------------------------
// Shared /app handler (GET + POST)
// ---------------------------------------------------------------------------
async function appHandler(req, res) {
  try {
    const success_msg = req.query.msg || null;
    const page = req.query.page || 'dashboard';
    const user = req.session.user;

    // -----------------------------------------------------------------
    // Deletion via GET query params
    // -----------------------------------------------------------------
    if (req.query.delete && req.query.table && req.query.id) {
      const table = req.query.table;
      const id = req.query.id;

      if (table === 'courses') {
        await Course.findByIdAndDelete(id);
      } else if (table === 'subjects') {
        await Subject.findByIdAndDelete(id);
      } else if (table === 'staff' || table === 'students') {
        await User.findByIdAndDelete(id);
      }

      return res.redirect(`/app?page=${req.query.page}&msg=Record deleted successfully.`);
    }

    // -----------------------------------------------------------------
    // POST actions
    // -----------------------------------------------------------------
    if (req.method === 'POST') {
      const action = req.body.action;
      let msg = 'Action completed successfully.';

      switch (action) {
        case 'add_course': {
          const { name } = req.body;
          await Course.create({ name });
          msg = 'Course added successfully.';
          break;
        }

        case 'add_subject': {
          const { name, course_id } = req.body;
          await Subject.create({ name, course_id });
          msg = 'Subject added successfully.';
          break;
        }

        case 'add_staff': {
          await User.create({ ...req.body, role: 'staff' });
          msg = 'Staff member added successfully.';
          break;
        }

        case 'add_student': {
          await User.create({ ...req.body, role: 'student' });
          msg = 'Student added successfully.';
          break;
        }

        case 'save_attendance': {
          const { date, course_id, subject_id, attendance } = req.body;
          await Attendance.deleteMany({ date, subject_id, course_id });
          if (attendance && typeof attendance === 'object') {
            for (const student_id of Object.keys(attendance)) {
              await Attendance.create({
                student_id,
                subject_id,
                course_id,
                status: attendance[student_id],
                date
              });
            }
          }
          msg = 'Attendance saved successfully.';
          break;
        }

        case 'save_scores': {
          const { subject_id, score } = req.body;
          if (score && typeof score === 'object') {
            for (const student_id of Object.keys(score)) {
              const val = score[student_id];
              if (val !== '' && val !== undefined && val !== null) {
                await Score.findOneAndUpdate(
                  { student_id, subject_id },
                  { score: val },
                  { upsert: true, new: true }
                );
              }
            }
          }
          msg = 'Scores saved successfully.';
          break;
        }

        case 'apply_leave': {
          const { date, message } = req.body;
          await Leave.create({
            user_id: user._id,
            role: user.role,
            date,
            message
          });
          msg = 'Leave application submitted successfully.';
          break;
        }

        case 'update_leave': {
          const { leave_id, status } = req.body;
          await Leave.findByIdAndUpdate(leave_id, { status });
          msg = 'Leave request updated successfully.';
          break;
        }

        case 'send_notification': {
          const { message, type } = req.body;
          await Notification.create({ message, type });
          msg = 'Notification sent successfully.';
          break;
        }

        case 'send_feedback': {
          const { message } = req.body;
          await Feedback.create({ student_id: user._id, message });
          msg = 'Feedback submitted successfully.';
          break;
        }

        default:
          msg = 'No action taken.';
          break;
      }

      return res.redirect(`/app?page=${page}&msg=${encodeURIComponent(msg)}`);
    }

    // -----------------------------------------------------------------
    // GET rendering - build data object
    // -----------------------------------------------------------------
    const data = {
      user,
      page,
      success_msg,
      fetched_students: [],
      exam_students: [],
      existing_scores: {},
      existing_attendance: {}
    };

    data.courses = await Course.find();
    data.subjects = await Subject.find().populate('course_id');

    if (page === 'dashboard') {
      data.total_students = await User.countDocuments({ role: 'student' });
      data.total_staff = await User.countDocuments({ role: 'staff' });
      data.total_courses = await Course.countDocuments();
      data.total_subjects = await Subject.countDocuments();
      data.att_count = await Attendance.countDocuments();

      if (user.role === 'student') {
        data.total_present = await Attendance.countDocuments({ student_id: user._id, status: 'Present' });
        data.total_total = await Attendance.countDocuments({ student_id: user._id });
      }
    } else if (page === 'manage_staff') {
      data.staffs = await User.find({ role: 'staff' });
    } else if (page === 'manage_students') {
      data.students = await User.find({ role: 'student' }).populate('course_id');
    } else if (page === 'manage_attendance' || page === 'take_attendance') {
      const { fetch_course, fetch_date, fetch_subject } = req.query;
      if (fetch_course && fetch_date && fetch_subject) {
        data.fetched_students = await User.find({ role: 'student', course_id: fetch_course });
        const existingRecords = await Attendance.find({
          date: fetch_date,
          subject_id: fetch_subject,
          course_id: fetch_course
        });
        existingRecords.forEach((rec) => {
          data.existing_attendance[rec.student_id.toString()] = rec.status;
        });
        data.fetch_date = fetch_date;
        data.fetch_course = fetch_course;
        data.fetch_subject = fetch_subject;
      }
    } else if (page === 'manage_exams') {
      const { fetch_course, fetch_subject } = req.query;
      if (fetch_course && fetch_subject) {
        data.exam_students = await User.find({ role: 'student', course_id: fetch_course });
        const existingScores = await Score.find({ subject_id: fetch_subject });
        existingScores.forEach((rec) => {
          data.existing_scores[rec.student_id.toString()] = rec.score;
        });
        data.fetch_course = fetch_course;
        data.fetch_subject = fetch_subject;
      }
    } else if (page === 'notifications') {
      if (user.role === 'admin') {
        data.leaves = await Leave.find().populate('user_id').sort('-created_at');
      }
    } else if (page === 'staff_notifs' || page === 'student_notifs') {
      const targetRole = page === 'staff_notifs' ? 'staff' : 'student';
      data.notifs = await Notification.find({ type: targetRole }).sort('-created_at');
    } else if (page === 'apply_leave') {
      data.my_leaves = await Leave.find({ user_id: user._id }).sort('-created_at');
    } else if (page === 'view_attendance') {
      if (user.role === 'staff') {
        data.logs = await Attendance.find()
          .populate('student_id')
          .populate('subject_id')
          .sort('-date')
          .limit(50);
      }
    } else if (page === 'my_attendance') {
      if (user.role === 'student') {
        data.my_att = await Attendance.find({ student_id: user._id })
          .populate('subject_id')
          .sort('-date');
      }
    } else if (page === 'exam_results') {
      if (user.role === 'student') {
        data.scores = await Score.find({ student_id: user._id }).populate('subject_id');
      }
    }

    res.render('app', data);
  } catch (err) {
    console.error('Error in appHandler:', err);
    res.status(500).send('An error occurred while loading the page.');
  }
}

app.get('/app', requireAuth, appHandler);
app.post('/app', requireAuth, appHandler);

// ---------------------------------------------------------------------------
// 404 catch-all
// ---------------------------------------------------------------------------
app.use((req, res) => {
  res.status(404).send(`Route Not Found: ${req.method} ${req.url}`);
});

// ---------------------------------------------------------------------------
// Connect to MongoDB and start server
// ---------------------------------------------------------------------------
mongoose.connect(MONGODB_URI)
  .then(async () => {
    console.log('Connected to MongoDB successfully.');
    await initAdmin();

    const PORT = process.env.PORT || 3000;
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to connect to MongoDB:', err);
    process.exit(1);
  });
