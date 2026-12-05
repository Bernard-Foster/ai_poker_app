// This is a basic Flutter widget test.
//
// To perform an interaction with a widget in your test, use the WidgetTester
// utility in the flutter_test package. For example, you can send tap and scroll
// gestures. You can also use WidgetTester to find child widgets in the widget
// tree, read text, and verify that the values of widget properties are correct.

import 'package:flutter_test/flutter_test.dart';

import 'package:poker_app/main.dart';

void main() {
  testWidgets('shows the poker card selection screen', (tester) async {
    await tester.pumpWidget(const MyApp());

    expect(find.text('Hero Card Selection'), findsOneWidget);
    expect(find.text('Hero Cards'), findsOneWidget);
    expect(find.text('Villain Cards'), findsOneWidget);
    expect(find.text('Add to Hero'), findsOneWidget);
    expect(find.text('Add to Villain'), findsOneWidget);
  });
}
