export function printHelp() {
  console.log(`Relement CLI

Usage
  relement <command>

Commands
  create <project-name>  Create a new project
  dev                    Start the dev server
  build                  Build for production
  preview                Preview the production build

Examples
  relement create my-app
  cd my-app
  npm install
  npm run dev

Options
  -h, --help  Show this help`);
}
