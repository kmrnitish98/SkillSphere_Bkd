import Progress from '../models/Progress.js';
import Course from '../models/Course.js';
import Lesson from '../models/Lesson.js';
import Section from '../models/Section.js';
import Quiz from '../models/Quiz.js';

// @desc    Update progress (mark lesson/quiz complete, update last accessed)
// @route   POST /api/v1/progress
// @access  Private/Student
export const updateProgress = async (req, res) => {
  try {
    const { courseId, lessonId, quizId, score, passed, sectionId, contentType } = req.body;
    
    let progress = await Progress.findOne({ user: req.user._id, course: courseId });
    if (!progress) {
      progress = new Progress({ user: req.user._id, course: courseId });
    }

    // Mark Lesson Complete
    if (lessonId && !progress.completedLessons.includes(lessonId)) {
      progress.completedLessons.push(lessonId);
    }

    // Mark Quiz Complete
    if (quizId) {
      const existingQuizIndex = progress.completedQuizzes.findIndex(q => q.quiz.toString() === quizId.toString());
      if (existingQuizIndex !== -1) {
        progress.completedQuizzes[existingQuizIndex] = { quiz: quizId, score, passed };
      } else {
        progress.completedQuizzes.push({ quiz: quizId, score, passed });
      }
    }

    // Update Last Accessed
    if (sectionId && (lessonId || quizId) && contentType) {
      progress.lastAccessedContent = {
        sectionId,
        contentId: lessonId || quizId,
        contentType
      };
    }

    // Calculate percentage
    const totalLessons = await Lesson.countDocuments({ section: { $in: await Section.find({ course: courseId }).distinct('_id') } });
    const totalQuizzes = await Quiz.countDocuments({ course: courseId });
    const completedItems = progress.completedLessons.length + progress.completedQuizzes.length;
    const totalItems = totalLessons + totalQuizzes;
    
    if (totalItems > 0) {
       progress.progressPercentage = Math.round((completedItems / totalItems) * 100);
    }

    await progress.save();
    res.json({ success: true, data: progress });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get user progress for a course
// @route   GET /api/v1/progress/:courseId
// @access  Private/Student
export const getProgress = async (req, res) => {
  try {
    const progress = await Progress.findOne({ user: req.user._id, course: req.params.courseId });
    res.json({ success: true, data: progress });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
