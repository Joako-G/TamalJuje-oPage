import React from 'react'

interface State {
    hasError: boolean
    error?: Error | null
}

interface Props { children?: React.ReactNode }

export class ErrorBoundary extends React.Component<Props, State> {
    constructor(props: Props) {
        super(props)
        this.state = { hasError: false, error: null }
    }

    static getDerivedStateFromError(error: Error) {
        return { hasError: true, error }
    }

    render() {
        if (this.state.hasError) {
            return (
                <div style={{ padding: 20 }}>
                    <h2>No pudimos mostrar esta sección</h2>
                    <p>Actualizá la página o intentá nuevamente en unos minutos.</p>
                </div>
            )
        }
        return this.props.children
    }
}

export default ErrorBoundary
