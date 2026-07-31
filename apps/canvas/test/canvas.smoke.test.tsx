import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Grid,
  H1,
  Pill,
  Stat,
  Table,
  useCanvasAction
} from '../src'
import { CanvasRoot } from '../src/runtime'
import { renderWithProvider } from './render'

function RareDiseaseCanvas() {
  const dispatch = useCanvasAction()

  return (
    <>
      <H1>Rare disease evidence canvas</H1>
      <Grid columns={2}>
        <Card>
          <CardHeader trailing={<Pill tone="success">complete</Pill>}>Phenotype matching</CardHeader>
          <CardBody>
            <Stat label="Recognized HPO terms" value="12" tone="success" />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>Candidate genes</CardHeader>
          <CardBody>
            <Table
              headers={['Gene', 'Evidence score']}
              rows={[
                ['KMT2D', '0.92'],
                ['KDM6A', '0.78']
              ]}
            />
          </CardBody>
        </Card>
      </Grid>
      <Button onClick={() => dispatch({ type: 'newComposerChat', userPrompt: 'Explain the KMT2D evidence.' })}>
        Ask Hermes
      </Button>
    </>
  )
}

describe('@hermes/canvas', () => {
  it('renders a biomedical canvas and bridges actions to the host', () => {
    const onAction = vi.fn()

    renderWithProvider(
      <CanvasRoot canvasId="rare-disease" onAction={onAction}>
        <RareDiseaseCanvas />
      </CanvasRoot>
    )

    expect(screen.getByRole('heading', { name: 'Rare disease evidence canvas' })).toBeInTheDocument()
    expect(screen.getByText('KMT2D')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ask Hermes' }))

    expect(onAction).toHaveBeenCalledWith({
      type: 'newComposerChat',
      userPrompt: 'Explain the KMT2D evidence.'
    })
  })
})
