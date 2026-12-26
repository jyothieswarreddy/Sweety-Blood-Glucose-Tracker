const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const {
  createReading,
  getReadings,
  getReadingById,
  updateReading,
  deleteReading,
} = require('../controllers/glucoseController');

const router = express.Router();

router.use(authMiddleware);

router.post('/', createReading);
router.get('/', getReadings);
router.get('/:id', getReadingById);
router.put('/:id', updateReading);
router.delete('/:id', deleteReading);

module.exports = router;
