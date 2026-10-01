import Role from '../data/enums/role.enum.js';
import User from '../models/User.js';

function getAdvisorEmail(body) {
  return typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
}

export async function addAdvisor(req, res, next) {
  try {
    const email = getAdvisorEmail(req.body);

    if (!email) {
      return res.status(400).json({ message: 'An advisor GUC email is required.' });
    }

    const advisor = await User.findOne({ email, role: Role.ADVISOR });

    if (!advisor) {
      return res.status(404).json({ message: 'No advisor account was found for this email.' });
    }

    if (!advisor.isActive) {
      return res.status(400).json({ message: 'Inactive advisor accounts cannot be added.' });
    }

    if (advisor.isInAdvisingSystem) {
      return res.status(409).json({ message: 'This advisor is already in the advising system.' });
    }

    advisor.isInAdvisingSystem = true;
    await advisor.save();

    return res.status(200).json({
      message: 'Advisor added to the advising system.',
      advisor: { id: advisor.id, fullName: advisor.fullName, email: advisor.email }
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeAdvisor(req, res, next) {
  try {
    const email = getAdvisorEmail(req.body);

    if (!email) {
      return res.status(400).json({ message: 'An advisor GUC email is required.' });
    }

    const advisor = await User.findOne({ email, role: Role.ADVISOR });

    if (!advisor) {
      return res.status(404).json({ message: 'No advisor account was found for this email.' });
    }

    if (!advisor.isInAdvisingSystem) {
      return res.status(409).json({ message: 'This advisor is not in the advising system.' });
    }

    advisor.isInAdvisingSystem = false;
    await advisor.save();

    return res.status(200).json({
      message: 'Advisor removed from the advising system.',
      advisor: { id: advisor.id, fullName: advisor.fullName, email: advisor.email }
    });
  } catch (error) {
    return next(error);
  }
}
