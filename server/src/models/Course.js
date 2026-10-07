
import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const courseSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },

    name: {
      type: String,
      required: true,
      trim: true
    },

    creditHours: {
      type: Number,
      required: true,
      min: 0
    },

    courseType: {
      type: String,
      enum: ['core', 'elective', 'huma'],
      required: true
    },

    facultyOrMajor: {
      type: [
        {
          type: String,
          trim: true,
          uppercase: true
        }
      ],
      required: true,
      validate: {
        validator: function (majors) {
          return majors.length > 0;
        },
        message: 'At least one faculty or major is required.'
      }
    },

    recommendedSemester: {
      type: Number,
      required: true,
      min: 1,
      max: 10
    },

    offeringSeasons: {
      type: [
        {
          type: String,
          enum: ['winter', 'spring', 'summer']
        }
      ],
      required: true,
      validate: {
        validator: function (seasons) {
          return seasons.length > 0;
        },
        message: 'At least one offering season is required.'
      }
    },

    prerequisites: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: 'Course'
        }
      ],
      default: []
    }
  },
  { timestamps: true }
);

export default model('Course', courseSchema);
