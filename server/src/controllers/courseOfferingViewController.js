import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';

function serializeOffering(offering) {
  const plain = offering.toObject({ virtuals: true });

  if (Array.isArray(plain.slots)) {
    plain.slots = plain.slots.map((slot) => ({
      ...slot,
      remainingCapacity:
        typeof slot.remainingCapacity === 'number'
          ? slot.remainingCapacity
          : (slot.maximumCapacity ?? 0) - (slot.assignedStudentCount ?? 0)
    }));
  }

  return plain;
}

export const listCourseOfferingsForTerm = async (req, res, next) => {
  try {
    const { term } = req.query;

    if (!term || !mongoose.Types.ObjectId.isValid(term)) {
      return res.status(400).json({
        status: 'error',
        message: 'A valid term query parameter is required.'
      });
    }

    const termExists = await AcademicTerm.exists({ _id: term });
    if (!termExists) {
      return res.status(404).json({
        status: 'error',
        message: 'Academic term not found.'
      });
    }

    const offerings = await CourseOffering.find({ term })
      .populate('course', 'code name creditHours courseType')
      .populate('term', 'academicYear season')
      .select('-__v')
      .sort({ 'course.code': 1 });

    return res.status(200).json({
      status: 'success',
      data: offerings.map(serializeOffering)
    });
  } catch (error) {
    return next(error);
  }
};

export const getCourseOfferingById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid course offering ID.'
      });
    }

    const offering = await CourseOffering.findById(id)
      .populate('course')
      .populate('term')
      .select('-__v');

    if (!offering) {
      return res.status(404).json({
        status: 'error',
        message: 'Course offering not found.'
      });
    }

    return res.status(200).json({
      status: 'success',
      data: serializeOffering(offering)
    });
  } catch (error) {
    return next(error);
  }
};
