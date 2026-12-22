"""Authentication and current-user profile endpoints."""

from drf_spectacular.utils import extend_schema
from rest_framework import status as http_status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.views import TokenRefreshView as SimpleJWTTokenRefreshView

from apps.accounts.models import User
from apps.accounts.serializers import (
    LoginRequestSerializer,
    LogoutRequestSerializer,
    RegisterRequestSerializer,
    UserProfileSerializer,
    UserProfileUpdateSerializer,
)
from apps.accounts.services import (
    authenticate_user,
    logout_user,
    register_user,
    update_user_profile,
)
from apps.core.responses import success_response


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"
    authentication_classes: list = []

    @extend_schema(request=RegisterRequestSerializer, responses=UserProfileSerializer)
    def post(self, request):
        serializer = RegisterRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, tokens = register_user(**serializer.validated_data, request=request)
        return success_response(
            request,
            data={
                "user": UserProfileSerializer(user).data,
                "tokens": tokens,
            },
            status_code=http_status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"
    authentication_classes: list = []

    @extend_schema(request=LoginRequestSerializer, responses=UserProfileSerializer)
    def post(self, request):
        serializer = LoginRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, tokens = authenticate_user(**serializer.validated_data, request=request)
        return success_response(
            request,
            data={
                "user": UserProfileSerializer(user).data,
                "tokens": tokens,
            },
        )


class RefreshTokenView(SimpleJWTTokenRefreshView):
    permission_classes = [AllowAny]
    authentication_classes: list = []
    serializer_class = TokenRefreshSerializer

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except TokenError as exc:
            raise InvalidToken(exc.args[0]) from exc
        except User.DoesNotExist as exc:
            # the token is still valid but its account was deleted
            raise InvalidToken() from exc
        return success_response(request, data=serializer.validated_data)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=LogoutRequestSerializer, responses={200: None})
    def post(self, request):
        serializer = LogoutRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        logout_user(
            refresh_token=serializer.validated_data["refresh"],
            user=request.user,
            request=request,
        )
        return success_response(request, data={"logged_out": True})


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=UserProfileSerializer)
    def get(self, request):
        return success_response(request, data=UserProfileSerializer(request.user).data)

    @extend_schema(request=UserProfileUpdateSerializer, responses=UserProfileSerializer)
    def patch(self, request):
        serializer = UserProfileUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = update_user_profile(
            user=request.user,
            data=serializer.validated_data,
            request=request,
        )
        return success_response(request, data=UserProfileSerializer(user).data)
