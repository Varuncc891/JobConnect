import mongoose, { Schema, model, Document } from 'mongoose';
import validator from 'validator';

export interface IApplication extends Document {
  name: string;
  email: string;
  coverLetter: string;
  phone: number;
  address: string;
  jobId: mongoose.Schema.Types.ObjectId;
  resume: {
    public_id: string;
    url: string;
  };
  applicantID: {
    user: mongoose.Schema.Types.ObjectId;
    role: 'Job Seeker';
  };
  employerID: {
    user: mongoose.Schema.Types.ObjectId;
    role: 'Employer';
  };
  status: 'Pending' | 'Accepted' | 'Rejected';
  parsedProfile?: {
    skills: string[];
    experience: { company: string; role: string; duration: string }[];
    education: { degree: string; institution: string; year: string }[];
  };
  resumeText?: string;
  embedding?: number[];
}

const applicationSchema = new Schema<IApplication>({
  name: {
    type: String,
    required: [true, "Please enter your Name!"],
    minLength: [3, "Name must contain at least 3 Characters!"],
    maxLength: [30, "Name cannot exceed 30 Characters!"],
  },
  email: {
    type: String,
    required: [true, "Please enter your Email!"],
    validate: [validator.isEmail, "Please provide a valid Email!"],
  },
  coverLetter: {
    type: String,
    required: [true, "Please provide a cover letter!"],
  },
  phone: {
    type: Number,
    required: [true, "Please enter your Phone Number!"],
  },
  address: {
    type: String,
    required: [true, "Please enter your Address!"],
  },
  jobId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Job',
    required: true,
  },
  resume: {
    public_id: {
      type: String,
      required: true,
    },
    url: {
      type: String,
      required: true,
    },
  },
  applicantID: {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: ["Job Seeker"],
      required: true,
    },
  },
  employerID: {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: ["Employer"],
      required: true,
    },
  },
  status: {
    type: String,
    enum: ['Pending', 'Accepted', 'Rejected'],
    default: 'Pending',
  },
  parsedProfile: {
    skills: { type: [String], default: undefined },
    experience: { type: [{ company: String, role: String, duration: String }], default: undefined },
    education: { type: [{ degree: String, institution: String, year: String }], default: undefined },
  },
  resumeText: {
    type: String,
    select: false,
    maxlength: 12000,
  },
  embedding: {
    type: [Number],
    select: false,
  },
});

export const Application = model<IApplication>('Application', applicationSchema);
