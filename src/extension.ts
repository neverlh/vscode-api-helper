import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {


	const disposable = vscode.commands.registerCommand('api-helper.helloWorld', () => {
		vscode.window.showInformationMessage('1232352132332');
	});

	context.subscriptions.push(disposable);
}

export function deactivate() {}
