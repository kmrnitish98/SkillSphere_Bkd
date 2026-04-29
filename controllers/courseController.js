import Course from '../models/Course.js';
import Section from '../models/Section.js';
import Lesson from '../models/Lesson.js';
import Assessment from '../models/Assessment.js';
import { uploadFromBuffer } from '../utils/cloudinaryUpload.js';
import PDFDocument from 'pdfkit';

// @desc    Create a course
// @route   POST /api/v1/courses
// @access  Private/Mentor
export const createCourse = async (req, res) => {
  try {
    const { title, description, category, price, status } = req.body;
    let thumbnailUrl = 'https://via.placeholder.com/150'; // Default

    // If file uploaded for thumbnail
    if (req.file) {
      console.log('--- Uploading Thumbnail ---');
      console.log('API_KEY present?', !!process.env.CLOUDINARY_API_KEY);
      console.log('API_SECRET present?', !!process.env.CLOUDINARY_API_SECRET);

      const result = await uploadFromBuffer(req.file.buffer, 'skillsphere/thumbnails');
      thumbnailUrl = result.secure_url;
    }

    const course = await Course.create({
      title,
      description,
      category,
      mentor: req.user._id,
      price,
      status: status || 'draft',
      thumbnailUrl,
    });

    res.status(201).json({ success: true, data: course });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all published courses
// @route   GET /api/v1/courses
// @access  Public
export const getCourses = async (req, res) => {
  try {
    // Basic search/filter functionality
    const query = { status: 'published' };
    if (req.query.keyword) {
      query.title = { $regex: req.query.keyword, $options: 'i' };
    }

    const courses = await Course.find(query).populate('mentor', 'name email');
    res.json({ success: true, count: courses.length, data: courses });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get course by ID
// @route   GET /api/v1/courses/:id
// @access  Public
export const getCourseById = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id)
      .populate('mentor', 'name email')

    if (course) {
      res.json({ success: true, data: course });
    } else {
      res.status(404).json({ success: false, message: 'Course not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update course
// @route   PUT /api/v1/courses/:id
// @access  Private/Mentor
export const updateCourse = async (req, res) => {
  try {
    let course = await Course.findById(req.params.id);

    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    if (course.mentor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized to update' });
    }

    course = await Course.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true
    });

    res.json({ success: true, data: course });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete course
// @route   DELETE /api/v1/courses/:id
// @access  Private/Admin/Mentor
export const deleteCourse = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);

    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

    // Check if user is mentor of the course or an admin
    if (course.mentor.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized to delete' });
    }

    await course.deleteOne();
    res.json({ success: true, message: 'Course removed' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Add section to course
// @route   POST /api/v1/courses/:courseId/sections
// @access  Private/Mentor
export const addSection = async (req, res) => {
  try {
    const { courseId } = req.params;
    const { title, order } = req.body;

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    if (course.mentor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    const section = await Section.create({ course: courseId, title, order });
    res.status(201).json({ success: true, data: section });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update section
// @route   PUT /api/v1/sections/:id
// @access  Private/Mentor
export const updateSection = async (req, res) => {
  try {
    const { title, order } = req.body;
    let section = await Section.findById(req.params.id).populate('course');
    if (!section) return res.status(404).json({ success: false, message: 'Section not found' });
    if (section.course.mentor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    section = await Section.findByIdAndUpdate(req.params.id, { title, order }, { new: true });
    res.json({ success: true, data: section });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete section
// @route   DELETE /api/v1/sections/:id
// @access  Private/Mentor
export const deleteSection = async (req, res) => {
  try {
    const section = await Section.findById(req.params.id).populate('course');
    if (!section) return res.status(404).json({ success: false, message: 'Section not found' });
    if (section.course.mentor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    await section.deleteOne();
    // Also delete associated lessons
    await Lesson.deleteMany({ section: req.params.id });
    res.json({ success: true, message: 'Section deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};


// @desc    Add lesson to section
// @route   POST /api/v1/sections/:sectionId/lessons
// @access  Private/Mentor
export const addLesson = async (req, res) => {
  try {
    const { sectionId } = req.params;
    const { title, type, content, order, duration, videoUrl: reqVideoUrl } = req.body;

    const section = await Section.findById(sectionId).populate('course');
    if (!section) return res.status(404).json({ success: false, message: 'Section not found' });

    let videoUrl = reqVideoUrl || '';
    let pdfUrl = '';

    if (req.file) {
      if (type === 'video') {
        const result = await uploadFromBuffer(req.file.buffer, 'skillsphere/lessons', { resource_type: 'video' });
        videoUrl = result.secure_url;
      }
      if (type === 'pdf') {
        const result = await uploadFromBuffer(req.file.buffer, 'skillsphere/lessons', { 
          resource_type: 'raw',
          public_id: `${Date.now()}_note.pdf`
        });
        pdfUrl = result.secure_url;
      }
    }

    const lesson = await Lesson.create({
      section: sectionId,
      title,
      type,
      content,
      order,
      duration: duration || 0,
      videoUrl,
      pdfUrl
    });

    res.status(201).json({ success: true, data: lesson });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update lesson
// @route   PUT /api/v1/lessons/:id
// @access  Private/Mentor
export const updateLesson = async (req, res) => {
  try {
    const { title, type, content, order, duration, videoUrl: reqVideoUrl } = req.body;
    let lesson = await Lesson.findById(req.params.id).populate({
      path: 'section',
      populate: { path: 'course' }
    });

    if (!lesson) return res.status(404).json({ success: false, message: 'Lesson not found' });
    if (lesson.section.course.mentor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    let videoUrl = reqVideoUrl || lesson.videoUrl;
    let pdfUrl = lesson.pdfUrl;

    if (req.file) {
      if (type === 'video') {
        const result = await uploadFromBuffer(req.file.buffer, 'skillsphere/lessons', { resource_type: 'video' });
        videoUrl = result.secure_url;
      }
      if (type === 'pdf') {
        const result = await uploadFromBuffer(req.file.buffer, 'skillsphere/lessons', { 
          resource_type: 'raw',
          public_id: `${Date.now()}_note.pdf`
        });
        pdfUrl = result.secure_url;
      }
    }

    lesson = await Lesson.findByIdAndUpdate(req.params.id, {
      title, type, content, order, duration, videoUrl, pdfUrl
    }, { new: true });

    res.json({ success: true, data: lesson });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Add quiz/assignment/test
// @route   POST /api/v1/sections/:sectionId/assessments
// @access  Private/Mentor
export const addAssessment = async (req, res) => {
  try {
    const { sectionId } = req.params;
    // For quizzes: 'content' is stringified JSON questions.
    // For assignments: 'content' is pure text (theory) if no file is uploaded.
    const { title, type, content, passingScore, courseId, timeLimit } = req.body;

    let finalTimeLimit = timeLimit;
    let parsedContent = null;
    let pdfUrl = '';

    // Handle Quiz / Final Test formats
    if (type === 'quiz' || type === 'final_test') {
      if (type === 'final_test' && !finalTimeLimit && content) {
        parsedContent = typeof content === 'string' ? JSON.parse(content) : content;
        finalTimeLimit = parsedContent.length; // 1 min per question
      }
      parsedContent = typeof content === 'string' ? JSON.parse(content) : content;
    }

    // Handle Assignment Formats
    if (type === 'assignment') {
      if (req.file) {
        // Direct PDF file upload
        const result = await uploadFromBuffer(req.file.buffer, 'skillsphere/assignments', { 
          resource_type: 'raw',
          public_id: `${Date.now()}_assignment.pdf`
        });
        pdfUrl = result.secure_url;
      } else if (content && content.trim() !== '') {
        // Mentor wrote theory text directly; compute a PDF document dynamically
        const pdfBuffer = await new Promise((resolve, reject) => {
          const doc = new PDFDocument({ margin: 50 });
          const buffers = [];
          doc.on('data', buffers.push.bind(buffers));
          doc.on('end', () => resolve(Buffer.concat(buffers)));
          doc.on('error', reject);

          doc.fontSize(20).text(`Assignment - ${title}`, { align: 'center' });
          doc.moveDown();
          doc.fontSize(12).text(content);
          doc.end();
        });

        // Push buffer to Cloudinary
        const result = await uploadFromBuffer(pdfBuffer, 'skillsphere/assignments', { 
          resource_type: 'raw',
          public_id: `${Date.now()}_assignment.pdf`
        });
        pdfUrl = result.secure_url;
      }
    }

    const assessment = await Assessment.create({
      course: courseId,
      section: sectionId === 'null' ? null : sectionId, // null if it's the Final Test
      title,
      type,
      content: parsedContent,
      passingScore,
      timeLimit: finalTimeLimit,
      pdfUrl
    });

    res.status(201).json({ success: true, data: assessment });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get complete course curriculum
// @route   GET /api/v1/courses/:id/curriculum
// @access  Public
export const getCourseCurriculum = async (req, res) => {
  try {
    const { id } = req.params;
    const course = await Course.findById(id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

    const sections = await Section.find({ course: id }).sort({ order: 1 }).lean();
    const sectionIds = sections.map(s => s._id);

    const lessons = await Lesson.find({ section: { $in: sectionIds } }).sort({ order: 1 }).lean();
    const assessments = await Assessment.find({ course: id }).lean();

    // Attach lessons and section-level assessments to each section
    const formattedSections = sections.map(sec => {
      const secId = sec._id.toString();
      return {
        ...sec,
        lessons: lessons.filter(l => l.section && l.section.toString() === secId),
        assessments: assessments.filter(a => a.section && a.section.toString() === secId)
      };
    });

    // Extract Course-level Final Test (no section assigned)
    const finalTest = assessments.find(a => a.type === 'final_test' && !a.section);

    res.json({ success: true, data: { sections: formattedSections, finalTest } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
