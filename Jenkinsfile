pipeline {
    agent any
    environment {
        SERVER_IP = '125.22.74.58'
        SERVER_USER = 'ubuntu'
        PROJECT_DIR = '/home/ubuntu/tokenitize'
        SSH_KEY_ID = 'tokenitize-nova-ssh'
    }
    stages {
        stage('Deploy Backend') {
            steps {
                sshagent(credentials: [SSH_KEY_ID]) {
                    sh """
                        ssh -o StrictHostKeyChecking=no ${SERVER_USER}@${SERVER_IP} '
                            cd ${PROJECT_DIR}/rwa-backend &&
                            git checkout -- .env Dockerfile Dockerfile.hardhat Jenkinsfile 2>/dev/null; true &&
                            git pull origin main &&
                            cd ${PROJECT_DIR} &&
                            docker compose build backend blockchain &&
                            docker compose up -d backend blockchain &&
                            echo "Backend deployed successfully"
                        '
                    """
                }
            }
        }
    }
    post {
        success {
            echo 'Backend deployment successful!'
        }
        failure {
            echo 'Backend deployment failed!'
        }
    }
}
