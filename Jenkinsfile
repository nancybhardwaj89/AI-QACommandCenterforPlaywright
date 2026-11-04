pipeline {
agent any

```
tools {
    nodejs 'NodeJS-20'
}

environment {
    CI = 'true'
    PLAYWRIGHT_BROWSERS_PATH = "${WORKSPACE}/.cache/ms-playwright"
}

options {
    buildDiscarder(logRotator(numToKeepStr: '20'))
    timestamps()
    timeout(time: 60, unit: 'MINUTES')
    disableConcurrentBuilds()
}

stages {

    stage('Checkout Code') {
        steps {
            checkout scm
        }
    }

    stage('Install Dependencies') {
        steps {
            echo 'Installing npm dependencies...'
            sh 'npm ci'
        }
    }

    stage('ESLint Analysis') {
        steps {
            script {
                env.ESLINT_STATUS = sh(
                    script: 'npm run lint',
                    returnStatus: true
                ) == 0 ? 'SUCCESS' : 'FAILED'
            }
        }

        post {
            always {
                echo "Generating ESLint report..."

                sh 'npm run lint:report || true'

                publishHTML(target: [
                    allowMissing: true,
                    alwaysLinkToLastBuild: true,
                    keepAll: true,
                    reportDir: 'eslint-report',
                    reportFiles: 'index.html',
                    reportName: 'ESLint Report'
                ])
            }
        }
    }

    stage('Install Playwright Browsers') {
        steps {
            echo 'Installing Chromium browser...'
            sh 'npx playwright install chrome'
        }
    }

    stage('Run Playwright Tests') {
        steps {

            echo 'Cleaning previous reports...'
            sh '''
                rm -rf allure-results
                rm -rf playwright-report
                rm -rf test-results
            '''

            script {
                env.TEST_STATUS = sh(
                    script: 'npx playwright test',
                    returnStatus: true
                ) == 0 ? 'SUCCESS' : 'FAILED'
            }
        }

        post {
            always {

                echo "Archiving test artifacts..."

                archiveArtifacts artifacts: 'test-results/**/*',
                                 allowEmptyArchive: true

                publishHTML(target: [
                    allowMissing: true,
                    alwaysLinkToLastBuild: true,
                    keepAll: true,
                    reportDir: 'playwright-report',
                    reportFiles: 'index.html',
                    reportName: 'Playwright Report'
                ])
            }
        }
    }

    stage('Generate Allure Report') {
        steps {
            echo 'Generating Allure report...'

            allure([
                includeProperties: true,
                jdk: '',
                properties: [],
                reportBuildPolicy: 'ALWAYS',
                results: [[path: 'allure-results']]
            ])
        }
    }
}

post {

    always {
        echo "======================================="
        echo "PIPELINE SUMMARY"
        echo "======================================="
        echo "ESLint Status: ${env.ESLINT_STATUS}"
        echo "Test Status: ${env.TEST_STATUS}"
        echo "======================================="
    }

    success {
        echo "✅ Pipeline completed successfully"
    }

    failure {
        echo "❌ Pipeline failed — check console logs"
    }

    unstable {
        echo "⚠️ Pipeline completed with warnings"
    }
}
```

}
