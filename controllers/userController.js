import User from '../models/User.js';
import { uploadFromBuffer } from '../utils/cloudinaryUpload.js';

// @desc    Get all users (Admin only)
// @route   GET /api/v1/users
// @access  Private/Admin
export const getUsers = async (req, res) => {
  try {
    const users = await User.find({}).select('-password');
    res.json({ success: true, count: users.length, data: users });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get top mentors
// @route   GET /api/v1/users/top-mentors
// @access  Public
export const getTopMentors = async (req, res) => {
  try {
    const mentors = await User.aggregate([
      { $match: { role: 'mentor' } },
      { $limit: 4 },
      {
        $lookup: {
          from: 'courses',
          localField: '_id',
          foreignField: 'mentor',
          as: 'mentorCourses'
        }
      },
      {
        $addFields: {
          coursesCount: { $size: '$mentorCourses' },
          studentsCount: { $sum: '$mentorCourses.studentCount' },
          rating: { $avg: '$mentorCourses.averageRating' }
        }
      },
      {
        $unset: ['password', 'mentorCourses']
      }
    ]);
    res.json({ success: true, data: mentors });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete user (Admin only)
// @route   DELETE /api/v1/users/:id
// @access  Private/Admin
export const deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (user) {
      await user.deleteOne();
      res.json({ success: true, message: 'User removed' });
    } else {
      res.status(404).json({ success: false, message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Ban or Suspend user (Admin only)
// @route   PUT /api/v1/users/:id/ban
// @access  Private/Admin
export const banUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (user) {
      // For simplicity, we can add a 'status' or 'isBanned' field on User model,
      // but without changing the model significantly, let's just assume we update the role or add a field
      user.role = 'banned'; 
      await user.save();
      res.json({ success: true, message: 'User banned' });
    } else {
      res.status(404).json({ success: false, message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Add/Remove mentor to favorites
// @route   POST /api/v1/users/favorites/:mentorId
// @access  Private/Student
export const toggleFavoriteMentor = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const mentorId = req.params.mentorId;

    const isFavorited = user.favoriteMentors.includes(mentorId);

    if (isFavorited) {
      user.favoriteMentors = user.favoriteMentors.filter(
        (id) => id.toString() !== mentorId.toString()
      );
    } else {
      user.favoriteMentors.push(mentorId);
    }

    await user.save();
    res.json({ success: true, favoriteMentors: user.favoriteMentors });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update user profile
// @route   PUT /api/v1/users/profile
// @access  Private
export const updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Basic fields
    if (req.body.name) user.name = req.body.name;
    if (req.body.email) user.email = req.body.email;
    if (req.body.bio !== undefined) user.bio = req.body.bio;
    if (req.body.phone !== undefined) user.phone = req.body.phone;
    if (req.body.avatar !== undefined) user.avatar = req.body.avatar;
    if (req.body.timezone) user.timezone = req.body.timezone;
    if (req.body.language) user.language = req.body.language;

    // Social links
    if (req.body.socialLinks) {
      user.socialLinks = {
        ...user.socialLinks?.toObject?.() || user.socialLinks || {},
        ...req.body.socialLinks,
      };
    }

    // Notification preferences
    if (req.body.notificationPreferences) {
      user.notificationPreferences = {
        ...user.notificationPreferences?.toObject?.() || user.notificationPreferences || {},
        ...req.body.notificationPreferences,
      };
    }

    const updatedUser = await user.save();

    res.json({
      success: true,
      data: {
        _id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        bio: updatedUser.bio,
        phone: updatedUser.phone,
        avatar: updatedUser.avatar,
        socialLinks: updatedUser.socialLinks,
        timezone: updatedUser.timezone,
        language: updatedUser.language,
        notificationPreferences: updatedUser.notificationPreferences,
        createdAt: updatedUser.createdAt,
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Change user password
// @route   PUT /api/v1/users/change-password
// @access  Private
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Please provide current and new password' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }

    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Verify current password
    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }

    user.password = newPassword;
    await user.save();

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Upload user avatar
// @route   POST /api/v1/users/avatar
// @access  Private
export const uploadAvatar = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const result = await uploadFromBuffer(req.file.buffer, 'skillsphere/avatars');
    user.avatar = result.secure_url;
    await user.save();

    res.json({ success: true, avatarUrl: result.secure_url, message: 'Avatar updated successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

