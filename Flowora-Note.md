# Project: FlowOra
## A Beautiful, Lightweight, Intelligent Notepad, Code Editor & Visual Diagramming Workspace

Act as a senior software architect, desktop application engineer, and UI/UX designer. Build a production-quality desktop application named **FlowOra**.

The objective is to create a modern, extremely smooth, visually stunning, lightweight application that combines a rich text notepad, a programming-language-aware code editor, and an interactive visual drawing board.

The application should be simple to use, powerful when needed, dynamically extensible, and optimized for resource efficiency.

Do not turn this into an unnecessarily complicated IDE, project management system, or full-featured diagramming suite. Focus on delivering the core experience exceptionally well.

---

# 1. Core Product Concept

FlowOra must provide three integrated working experiences:

1. Notes — Create, edit, and organize ordinary text and formatted notes.
2. Code — Create and edit programming-language files with automatic language detection and syntax highlighting.
3. Board — Create interactive diagrams, flowcharts, technical illustrations, and visual explanations.

Users should be able to switch between these experiences without feeling that they are using different applications.

Provide a clean workspace with convenient navigation and an optional split-screen mode.

# 2. UI/UX Design Requirements

The interface must feel premium, modern, elegant, and exceptionally polished.

### Design direction

- Beautiful dark and light themes.
- Carefully designed neutral backgrounds with tasteful multicolored accents.
- Excellent typography and consistent spacing.
- Smooth transitions and subtle animations.
- Rounded toolbars, panels, buttons, and contextual menus.
- Beautiful icons for files, programming languages, drawing tools, and workspace actions.
- Consistent visual language throughout the application.
- Avoid unnecessary visual clutter, excessive gradients, and distracting animations.

### Main application layout

Design the application with:

**A. Top navigation**
- Application logo and name.
- New file.
- Open file.
- Save and Save As.
- Undo and Redo.
- Theme switcher.
- Workspace mode selector.
- Settings.

**B. Left sidebar**
- Recent files.
- Open documents.
- File type icons.
- File navigation.
- Optional collapsible sections.

**C. Main workspace**
- Tab-based document navigation.
- Dedicated Notes, Code, and Board experiences.
- Optional split-screen layout for viewing a document alongside its visual board.
- Proper handling of multiple open documents.

**D. Bottom status bar**
- Current file format.
- Detected programming language.
- Cursor position when editing code.
- Encoding and line-ending information where relevant.
- Current zoom level when working on the board.

All panels should be resizable or collapsible where appropriate.

# 3. Smart Notepad and Code Editor

This is one of the application's primary features.

Users must be able to create, open, edit, and save ordinary text files and programming-language source files.

### File compatibility

Support common formats, including:

- TXT
- MD
- JSON
- XML
- HTML
- CSS
- SCSS
- JavaScript
- TypeScript
- JSX
- TSX
- Python
- Java
- Kotlin
- C
- C++
- C#
- Go
- Rust
- PHP
- Ruby
- Swift
- Dart
- SQL
- YAML
- TOML
- Shell scripts
- PowerShell
- Other commonly used text-based formats.

The editor should be extensible so additional language support can be introduced without redesigning the application.

### Automatic language recognition

When a user opens or creates a file:

- Detect its programming language using its extension.
- Apply the appropriate syntax highlighting automatically.
- Display the corresponding programming-language icon.
- Assign an appropriate language label.
- Allow users to manually override the detected language.
- Fall back to plain text when the language cannot be identified.

For new files, provide a simple file creation menu with commonly used languages and their corresponding icons.

Examples:
- Python file → Python icon and Python syntax highlighting.
- Java file → Java icon and Java syntax highlighting.
- React TSX file → React/TypeScript icon and appropriate highlighting.
- JSON file → JSON icon and JSON syntax highlighting.
- Markdown file → Markdown icon and Markdown editing experience.

### Editor capabilities

Implement the essential functionality:

- Multicolored syntax highlighting.
- Line numbers.
- Auto indentation.
- Automatic bracket and quotation pairing.
- Bracket matching.
- Code folding where supported.
- Search and replace.
- Find next and previous.
- Word wrapping toggle.
- Adjustable font size.
- Tab-based multiple documents.
- Unsaved change indicators.
- Undo and Redo.
- Copy, Cut, Paste, Select All.
- Keyboard shortcuts.

Make the editing experience responsive and smooth, including when opening large text files.

Do not attempt to build a complete IDE. There is no requirement for terminals, debuggers, package managers, code execution, or AI-generated code.

# 4. Interactive Visual Drawing Board

This feature should take inspiration from the simplicity and usability of Excalidraw, while having its own distinctive FlowOra design language.

Create an interactive, infinite-style canvas with a clean and minimal toolbar.

### Essential drawing tools

Provide the following tools:

- Selection and movement.
- Freehand drawing.
- Rectangle.
- Rounded rectangle.
- Circle and ellipse.
- Straight line.
- Arrow.
- Connector.
- Text.
- Sticky notes.
- Eraser.
- Hand/pan tool.

### Object customization

Users should be able to customize:

- Fill color.
- Border color.
- Border thickness.
- Opacity.
- Font size.
- Font weight.
- Text alignment.
- Arrow styles.
- Line styles.
- Background color.

Provide a beautiful preset color palette and a simple custom color picker.

### Canvas interaction

Support:

- Dragging and moving objects.
- Resizing and rotating objects where appropriate.
- Selecting multiple objects.
- Grouping and ungrouping.
- Copy, paste, and delete.
- Undo and Redo.
- Zoom in and out.
- Canvas panning.
- Optional grid and snap-to-grid.
- Alignment guides.
- Keyboard shortcuts.
- Contextual menus on selected objects.

Connectors must remain attached to their relevant objects when those objects are moved.

All drawing operations should feel immediate and responsive.

# 5. Predefined Components and Templates

Provide a collection of reusable components so users do not need to draw everything manually.

### Flowchart components

- Start.
- End.
- Process.
- Decision.
- Input.
- Output.
- Database.
- Document.
- Connector.
- Subprocess.

### Software architecture components

- Frontend.
- Backend service.
- API gateway.
- Microservice.
- Database.
- Cache.
- Message broker.
- External service.
- Cloud component.
- User/client.

### Technical explanation components

- Code snippet card.
- Information card.
- Heading and description.
- Note card.
- Warning card.
- Comparison card.
- Label and annotation.

### Predefined templates

Include a small, useful collection of ready-to-use templates:

1. Basic flowchart.
2. Software architecture diagram.
3. Microservices architecture.
4. Database relationship diagram.
5. API request lifecycle.
6. Sequence diagram.
7. Decision-making flow.
8. Mind map.
9. Learning and explanation board.
10. Blank canvas.

Templates must be editable after insertion. Users should be able to change their colors, labels, connections, and positions.

Keep the component and template system modular so new templates can be added without changing the main canvas engine.

# 6. Connecting Notes, Code, and Visual Boards

The three experiences should complement one another.

Examples:

- A user writes a technical explanation and opens a board beside it.
- A user selects a code snippet and inserts it into the board as a syntax-highlighted code card.
- A user creates a microservices architecture diagram and adds explanatory text.
- A user creates a flowchart to explain a programming algorithm.
- A user writes study notes and creates a mind map to explain them visually.

Provide an intuitive way to switch between Notes, Code, and Board.

Where practical, support split-screen editing without compromising the available working space.

# 7. File Management and Saving

File handling is critical.

FlowOra must support ordinary files as well as its own editable project format.

### Standard files

Users must be able to:

- Open existing `.txt`, `.md`, and supported programming-language files.
- Edit their contents.
- Save them while preserving their original file extensions.
- Create new files with the appropriate extensions.
- Use Save and Save As.
- Reopen previously edited files without losing content.

Do not unnecessarily convert standard files into a proprietary format.

### Native FlowOra project format

Introduce a dedicated file extension:

`.prismnote`

When users save a complete FlowOra workspace as a project, save it using this extension.

The native project format should preserve:

- Document content.
- Document type and detected language.
- Board objects and their properties.
- Connections and grouping.
- Relevant workspace settings.
- Any supported embedded assets.

A `.prismnote` file must reopen in FlowOra with its content and board fully editable.

Use a simple, versioned, documented internal file structure that supports future compatibility and migration.

Implement reliable saving, including unsaved-change detection and safe file writes.

### Operating system integration

For Windows desktop installation:

- Register `.prismnote` as a FlowOra file type.
- Associate the extension with FlowOra.
- Allow users to open a `.prismnote` file directly from File Explorer.
- Display a suitable application icon for native FlowOra documents.
- Handle file opening through the application when it is already running.

# 8. Exporting and Presentations

Provide practical export options for the visual board:

- PNG.
- SVG.
- PDF.

Preserve text, shapes, lines, colors, and layout as accurately as possible.

Allow users to export the board at an appropriate resolution and with optional transparent or solid backgrounds where supported.

Standard text and code files must remain available in their original formats.

# 9. Themes and Personalization

Create two complete application themes:

### Dark theme
- Deep charcoal or slate backgrounds.
- Comfortable contrast.
- Clearly distinguishable editor syntax colors.
- Tasteful accent colors.
- Avoid pure-black surfaces everywhere.

### Light theme
- Soft white or neutral surfaces.
- Comfortable text contrast.
- Subtle borders and shadows.
- Clearly distinguishable syntax highlighting.

Theme changes should update the entire application consistently, including the editor, sidebars, menus, board toolbar, dialogs, and canvas.

Remember the user's theme preference between sessions.

# 10. Technical Architecture and Performance

Build this application with a lightweight, modular architecture.

Preferred implementation direction:

- Desktop shell: Tauri 2.
- Frontend: React and TypeScript.
- Code editor: CodeMirror 6.
- Backend/native integration: Rust through Tauri.
- Visual board: Efficient SVG-based rendering and interaction, using Canvas only where it provides a clear performance advantage.
- File storage: Native filesystem access through the desktop backend.

Use compatible, stable versions of the chosen dependencies.

If an existing repository already uses a suitable technology stack, inspect it first and preserve the established architecture rather than replacing it unnecessarily.

### Architecture requirements

Organize the application into clearly separated modules:

- Application shell.
- Workspace and navigation.
- Document management.
- Text and code editor.
- Language detection and highlighting.
- Drawing board.
- Shape and component library.
- Template management.
- File operations.
- Project serialization.
- Theme management.
- Settings and preferences.

Maintain clear boundaries between modules without introducing unnecessary services or abstractions.

### Performance requirements

Performance is a core requirement, not an afterthought.

- Keep CPU, RAM, and GPU consumption low.
- Avoid unnecessary background processes.
- Avoid excessive React re-renders.
- Use efficient state updates.
- Load language support only when needed where practical.
- Avoid loading large modules unnecessarily.
- Keep drawing interactions smooth.
- Avoid memory leaks and unnecessary event listeners.
- Handle large text files without freezing the UI.
- Make document switching immediate.
- Keep animations subtle and inexpensive.
- Use lazy loading where it produces meaningful benefits.

The application must work offline for its core features.

Do not introduce a database, cloud backend, authentication, synchronization, collaboration system, or plugin marketplace in the initial version.

# 11. Quality, Reliability, and Testing

Implement proper error handling for:

- Unsupported file types.
- Invalid or corrupted project files.
- Permission errors.
- Failed saves.
- Missing files.
- Invalid board data.

Important safeguards:

- Never silently overwrite a file without the appropriate user action.
- Detect unsaved changes before closing documents.
- Preserve the original contents of files whenever possible.
- Ensure invalid project files cannot crash the application.
- Make undo and redo work reliably across editing and drawing operations.

Add focused automated tests for file operations, language detection, project serialization, and core drawing interactions.

Test the actual desktop application, not just isolated frontend components.

# 12. Implementation Priorities

Develop the product in practical stages, keeping the application usable throughout.

**Stage 1 — Application foundation**
- Desktop shell.
- Premium UI.
- Dark and light themes.
- Navigation and workspace.
- File opening and saving.

**Stage 2 — Notes and code editor**
- Multiple documents.
- Language recognition.
- Syntax highlighting.
- Essential editing tools.
- Language-specific file icons.

**Stage 3 — Visual board**
- Canvas interaction.
- Essential drawing tools.
- Selection and resizing.
- Colors and styling.
- Undo and redo.

**Stage 4 — Templates and integration**
- Predefined flowchart and architecture components.
- Reusable templates.
- Code snippet cards.
- Notes and board split view.

**Stage 5 — Native project format and final quality**
- `.prismnote` serialization.
- Windows file association.
- PNG, SVG, and PDF export.
- Performance optimization.
- Testing and packaging.

# 13. Final Acceptance Criteria

The project is not complete merely because a visually attractive UI has been created.

The finished application must demonstrate that:

1. It opens and edits normal text files.
2. It opens and edits commonly used programming-language files.
3. It automatically identifies supported languages and applies syntax highlighting.
4. It displays appropriate programming-language icons.
5. Users can create new files and save them using the correct extensions.
6. The drawing board supports actual object creation, editing, selection, movement, and deletion.
7. Predefined components and templates are functional and editable.
8. Notes, code snippets, and visual explanations can coexist in a workspace.
9. `.prismnote` projects can be saved, closed, reopened, and edited without losing their contents.
10. The application works correctly with its Windows file association.
11. Dark and light themes work consistently.
12. Undo, redo, keyboard shortcuts, and unsaved-change detection work reliably.
13. The application remains smooth and responsive during normal and demanding usage.
14. The application can be packaged and installed as a working Windows desktop application.

## Final Development Principles

Always prioritize:

- Beautiful design over unnecessary decoration.
- Useful functionality over an excessive feature count.
- Low resource consumption over unnecessary dependencies.
- Modular implementation over monolithic code.
- Dynamic and reusable components over hardcoded screens.
- Reliable file handling over superficial demonstrations.
- Smooth user interaction over excessive animations.

Do not build placeholder buttons, fake file operations, nonfunctional templates, or visual-only interactions.

Do not add features simply because they are technically possible.

The final result should feel like a premium, carefully engineered desktop application: a beautiful place where users can write notes, work with code, draw technical diagrams, and explain complex ideas without needing multiple applications.