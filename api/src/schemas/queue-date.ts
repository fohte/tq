import { z } from 'zod'

export const queueDateSchema = z.iso.date('Invalid date format (YYYY-MM-DD)')
