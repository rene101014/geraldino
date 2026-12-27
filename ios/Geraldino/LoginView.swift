import SwiftUI

struct LoginView: View {
    @Environment(Session.self) private var session
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focus: Field?

    private enum Field { case email, password }
    private var ready: Bool { !email.isEmpty && !password.isEmpty && !busy }

    var body: some View {
        ScrollView {
            VStack(spacing: 28) {
                Image("Logo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 84, height: 84)
                    .accessibilityHidden(true)
                VStack(spacing: 6) {
                    Text("Geraldino").font(.largeTitle.bold())
                    Text("Entra con tu cuenta de la oficina.").foregroundStyle(.secondary)
                }
                VStack(spacing: 12) {
                    TextField("Correo", text: $email)
                        .textContentType(.username)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .email)
                        .submitLabel(.next)
                        .onSubmit { focus = .password }
                        .modifier(InputBox())
                    SecureField("Clave", text: $password)
                        .textContentType(.password)
                        .focused($focus, equals: .password)
                        .submitLabel(.go)
                        .onSubmit(enter)
                        .modifier(InputBox())
                }
                if let error {
                    Text(error).font(.callout).foregroundStyle(.red).multilineTextAlignment(.center)
                }
                Button(action: enter) {
                    Group {
                        if busy { ProgressView() } else { Text("Entrar").fontWeight(.semibold) }
                    }
                    .frame(maxWidth: .infinity, minHeight: 28)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(!ready)
                Link("¿Olvidaste tu clave?", destination: Config.forgotPassword).font(.callout)
            }
            .padding(24)
            .padding(.top, 60)
            .frame(maxWidth: 480)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private func enter() {
        guard ready else { return }
        focus = nil
        busy = true
        error = nil
        Task {
            do {
                try await session.signIn(
                    email: email.trimmingCharacters(in: .whitespaces).lowercased(),
                    password: password
                )
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}

private struct InputBox: ViewModifier {
    func body(content: Content) -> some View {
        content.padding(14).background(.fill.tertiary, in: .rect(cornerRadius: 12))
    }
}
