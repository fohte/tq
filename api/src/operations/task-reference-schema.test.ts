import { expect, it } from 'vitest'
import { z } from 'zod'

import { operations } from '#operations/index'

const taskNumber = '456'
const invalidTaskReference = 'not-a-task-reference'
type OperationInputSchema = z.ZodObject<Readonly<Record<string, z.ZodType>>>

function isTaskReferenceField(
  operationPath: readonly string[],
  fieldName: string,
) {
  const normalizedName = fieldName.toLowerCase()

  return (
    normalizedName === 'taskid' ||
    normalizedName === 'taskids' ||
    normalizedName.endsWith('taskid') ||
    normalizedName.endsWith('taskids') ||
    normalizedName === 'parentid' ||
    normalizedName === 'descendantof' ||
    normalizedName === 'blockedby' ||
    normalizedName.startsWith('duplicateof') ||
    (operationPath[0] === 'task' &&
      (normalizedName === 'id' || normalizedName === 'ids'))
  )
}

function isListTaskReference(fieldName: string) {
  const normalizedName = fieldName.toLowerCase()
  return (
    normalizedName === 'taskids' ||
    normalizedName.endsWith('taskids') ||
    normalizedName === 'ids' ||
    normalizedName === 'blockedby'
  )
}

const taskReferenceFields = operations.flatMap((operation) => {
  const schemas: { name: string; schema: OperationInputSchema }[] = [
    { name: 'inputSchema', schema: operation.inputSchema },
  ]
  if ('mcpInputSchema' in operation) {
    schemas.push({ name: 'mcpInputSchema', schema: operation.mcpInputSchema })
  }

  return schemas.flatMap(({ name: schemaName, schema }) =>
    Object.entries(schema.shape).flatMap(([fieldName, fieldSchema]) =>
      isTaskReferenceField(operation.path, fieldName)
        ? [{ operation, schemaName, fieldName, fieldSchema }]
        : [],
    ),
  )
})

it('accepts task numbers in every operation task reference schema', () => {
  const invalidSchemas = taskReferenceFields.flatMap(
    ({ operation, schemaName, fieldName, fieldSchema }) => {
      const isListField = isListTaskReference(fieldName)
      const isStringEncodedTaskIdFilter =
        operation.path[0] === 'task' &&
        (operation.path[1] === 'list' || operation.path[1] === 'search') &&
        fieldName.toLowerCase() === 'ids'
      const taskNumberInputs = isStringEncodedTaskIdFilter
        ? [taskNumber, [taskNumber]]
        : isListField
          ? [[taskNumber], [456]]
          : [taskNumber, 456]
      const invalidTaskReferenceInput = isListField
        ? [invalidTaskReference]
        : invalidTaskReference
      const acceptsTaskNumber = taskNumberInputs.every(
        (input) => fieldSchema.safeParse(input).success,
      )
      const rejectsInvalidTaskReference = !fieldSchema.safeParse(
        invalidTaskReferenceInput,
      ).success

      return acceptsTaskNumber && rejectsInvalidTaskReference
        ? []
        : [
            {
              operation: operation.path.join(' '),
              schema: schemaName,
              field: fieldName,
              acceptsTaskNumber,
              rejectsInvalidTaskReference,
            },
          ]
    },
  )

  expect(invalidSchemas).toEqual([])
})

it('parses a tq- prefixed number into the same value as the bare number', () => {
  const parsed = taskReferenceFields.map(
    ({ operation, schemaName, fieldName, fieldSchema }) => {
      const parse = (reference: string) =>
        fieldSchema.safeParse(
          isListTaskReference(fieldName) ? [reference] : reference,
        ).data
      return {
        field: `${operation.path.join(' ')} ${schemaName}.${fieldName}`,
        bare: parse(taskNumber),
        lower: parse(`tq-${taskNumber}`),
        upper: parse(`TQ-${taskNumber}`),
      }
    },
  )

  expect(parsed).toEqual(
    taskReferenceFields.map(({ operation, schemaName, fieldName }) => {
      const value = isListTaskReference(fieldName) ? [taskNumber] : taskNumber
      return {
        field: `${operation.path.join(' ')} ${schemaName}.${fieldName}`,
        bare: value,
        lower: value,
        upper: value,
      }
    }),
  )
})
